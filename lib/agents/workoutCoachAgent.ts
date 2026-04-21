import type { Exercise } from "@prisma/client";
import { z } from "zod";
import { BaseAgent } from "@/lib/agents/base";
import { deterministicExecution } from "@/lib/agents/execution";
import type { WorkoutCoachAgentInput, WorkoutCoachAgentOutput } from "@/lib/agents/contracts";
import { shouldUseLlmRefinement } from "@/lib/agents/runtime";
import { generateStructuredOutputWithTrace } from "@/lib/llm/structured";

type GoalProfile = WorkoutCoachAgentInput["goalProfile"];
type ScheduledDay = WorkoutCoachAgentInput["scheduledDays"][number];
type PlannedExercise = WorkoutCoachAgentOutput["dayPlans"][number]["exercises"][number];

type TrainingMode = "strength" | "hypertrophy" | "endurance" | "rehab";
type DaySlot = {
  id: string;
  primaryPatterns: string[];
  fallbackPatterns: string[];
  preferredMuscles?: string[];
  requireCompound?: boolean;
  accessoryBias?: boolean;
};

const FALLBACK_PATTERNS = ["squat", "hinge", "horizontal_push", "horizontal_pull", "isometric"];

const FOCUS_MUSCLE_MAP: Record<string, string[]> = {
  legs: ["legs", "hamstrings", "glutes", "posterior_chain", "calves"],
  glutes: ["glutes", "posterior_chain", "legs"],
  back: ["back", "posterior_chain", "lats"],
  chest: ["chest"],
  shoulders: ["shoulders"],
  arms: ["biceps", "triceps", "forearms"],
  core: ["core"],
};

const MAX_LLM_EXERCISES = 22;

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function normalizeRepRange(value: string) {
  const match = value.match(/(\d+)\s*-\s*(\d+)/);
  if (!match) {
    return null;
  }
  const min = Number(match[1]);
  const max = Number(match[2]);
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return null;
  }
  const lower = Math.max(1, Math.min(min, max));
  const upper = Math.max(lower, Math.max(min, max));
  return `${lower}-${upper}`;
}

function parseRepRange(value: string) {
  const normalized = normalizeRepRange(value);
  if (!normalized) {
    return null;
  }
  const [minRaw, maxRaw] = normalized.split("-");
  return {
    min: Number(minRaw),
    max: Number(maxRaw),
  };
}

function getPreferredEquipment(goalProfile: GoalProfile) {
  const normalized = goalProfile.equipment.map((item) => item.toLowerCase());
  const positives = normalized.filter(
    (item) => !item.startsWith("no ") && item !== "home gym" && item !== "minimal equipment",
  );
  return new Set(positives);
}

function hasPainSignals(goalProfile: GoalProfile) {
  return goalProfile.injuries.length > 0 || goalProfile.painMentions.length > 0;
}

function resolveTrainingMode(goalProfile: GoalProfile): TrainingMode {
  if (goalProfile.primaryGoals.includes("rehab")) {
    return "rehab";
  }
  if (goalProfile.primaryGoals.includes("strength")) {
    return "strength";
  }
  if (goalProfile.primaryGoals.includes("endurance")) {
    return "endurance";
  }
  return "hypertrophy";
}

function exercisePreferenceScore(exerciseName: string, likedExercises: string[]) {
  if (likedExercises.length === 0) {
    return 0;
  }

  const normalizedName = exerciseName.toLowerCase();
  let score = 0;

  for (const liked of likedExercises) {
    const normalizedLiked = liked.trim().toLowerCase();
    if (!normalizedLiked) {
      continue;
    }

    if (normalizedName === normalizedLiked) {
      score += 100;
      continue;
    }

    if (normalizedName.includes(normalizedLiked) || normalizedLiked.includes(normalizedName)) {
      score += 60;
      continue;
    }

    const tokenMatches = normalizedLiked
      .split(/\s+/)
      .filter((token) => token.length > 2)
      .filter((token) => normalizedName.includes(token)).length;

    score += tokenMatches * 10;
  }

  return score;
}

function applyEquipmentConstraints(exercises: Exercise[], equipmentPrefs: string[]) {
  const normalized = equipmentPrefs.map((item) => item.toLowerCase());
  const allowsMachines = normalized.includes("machine") || normalized.includes("machines");
  let filtered = exercises;

  if (normalized.includes("no machines")) {
    filtered = filtered.filter((exercise) => exercise.equipment !== "machine");
  }
  if (normalized.includes("no barbell")) {
    filtered = filtered.filter((exercise) => exercise.equipment !== "barbell");
  }
  if (normalized.includes("home gym") && !allowsMachines && !normalized.includes("cable")) {
    filtered = filtered.filter((exercise) => exercise.equipment !== "machine" && exercise.equipment !== "cable");
  }
  if (normalized.includes("minimal equipment")) {
    filtered = filtered.filter((exercise) =>
      ["bodyweight", "dumbbells", "kettlebells", "resistance bands", "bands"].includes(exercise.equipment),
    );
  }

  return filtered;
}

function removeDisliked(exercises: Exercise[], dislikedExercises: string[]) {
  if (dislikedExercises.length === 0) {
    return exercises;
  }
  const normalizedDisliked = dislikedExercises.map((item) => item.toLowerCase());
  return exercises.filter(
    (exercise) =>
      !normalizedDisliked.some((disliked) => exercise.name.toLowerCase().includes(disliked) || disliked.includes(exercise.name.toLowerCase())),
  );
}

function buildCandidateExerciseLibrary(goalProfile: GoalProfile, availableExercises: Exercise[]) {
  return removeDisliked(
    applyEquipmentConstraints(availableExercises, goalProfile.equipment),
    goalProfile.dislikedExercises,
  );
}

function exerciseCountForDuration(durationMinutes: number | undefined) {
  const duration = durationMinutes ?? 60;
  if (duration <= 35) return 3;
  if (duration <= 45) return 4;
  if (duration <= 60) return 5;
  if (duration <= 75) return 6;
  return 7;
}

function setBudgetForDuration(durationMinutes: number | undefined, mode: TrainingMode) {
  const duration = durationMinutes ?? 60;
  let budget = duration <= 35 ? 9 : duration <= 45 ? 12 : duration <= 60 ? 15 : duration <= 75 ? 19 : 23;
  if (mode === "strength") {
    budget -= 1;
  }
  if (mode === "rehab") {
    budget -= 2;
  }
  return clamp(budget, 7, 24);
}

function splitBlueprint(splitLabel: string, focusAreas: string[], durationMinutes?: number): DaySlot[] {
  const split = splitLabel.toLowerCase();
  const legFocus = focusAreas.includes("legs") || focusAreas.includes("glutes");

  if (split === "push") {
    return [
      { id: "push-main-1", primaryPatterns: ["horizontal_push", "incline_push"], fallbackPatterns: ["vertical_push"], requireCompound: true },
      { id: "push-main-2", primaryPatterns: ["vertical_push"], fallbackPatterns: ["incline_push", "horizontal_push"], requireCompound: true },
      { id: "push-balance-pull", primaryPatterns: ["horizontal_pull"], fallbackPatterns: ["vertical_pull"], accessoryBias: true },
      { id: "push-shoulder", primaryPatterns: ["abduction"], fallbackPatterns: ["vertical_push"], preferredMuscles: ["shoulders"], accessoryBias: true },
      { id: "push-triceps", primaryPatterns: ["elbow_extension"], fallbackPatterns: ["horizontal_push"], preferredMuscles: ["triceps"], accessoryBias: true },
    ];
  }

  if (split === "pull") {
    return [
      { id: "pull-main-1", primaryPatterns: ["vertical_pull"], fallbackPatterns: ["horizontal_pull"], requireCompound: true },
      { id: "pull-main-2", primaryPatterns: ["horizontal_pull"], fallbackPatterns: ["vertical_pull"], requireCompound: true },
      { id: "pull-posterior", primaryPatterns: ["hinge"], fallbackPatterns: ["single_leg"], preferredMuscles: ["posterior_chain"], accessoryBias: true },
      { id: "pull-biceps", primaryPatterns: ["elbow_flexion"], fallbackPatterns: ["horizontal_pull"], preferredMuscles: ["biceps"], accessoryBias: true },
      { id: "pull-core", primaryPatterns: ["isometric"], fallbackPatterns: ["hinge"], preferredMuscles: ["core"], accessoryBias: true },
    ];
  }

  if (split === "legs" || split === "lower") {
    return [
      { id: "legs-main-1", primaryPatterns: ["squat"], fallbackPatterns: ["single_leg"], requireCompound: true },
      { id: "legs-main-2", primaryPatterns: ["hinge"], fallbackPatterns: ["hip_extension", "single_leg"], requireCompound: true },
      { id: "legs-unilateral", primaryPatterns: ["single_leg"], fallbackPatterns: ["squat"], preferredMuscles: ["legs", "glutes"], accessoryBias: true },
      { id: "legs-knee-ext", primaryPatterns: ["knee_extension"], fallbackPatterns: ["squat"], preferredMuscles: ["legs"], accessoryBias: true },
      { id: "legs-knee-flex", primaryPatterns: ["knee_flexion"], fallbackPatterns: ["hinge"], preferredMuscles: ["hamstrings"], accessoryBias: true },
      { id: "legs-core", primaryPatterns: ["isometric"], fallbackPatterns: ["single_leg"], preferredMuscles: ["core"], accessoryBias: true },
    ];
  }

  if (split === "upper") {
    const slots: DaySlot[] = [
      { id: "upper-main-push", primaryPatterns: ["horizontal_push", "incline_push"], fallbackPatterns: ["vertical_push"], requireCompound: true },
      { id: "upper-main-pull", primaryPatterns: ["horizontal_pull", "vertical_pull"], fallbackPatterns: ["vertical_pull"], requireCompound: true },
      { id: "upper-pull-2", primaryPatterns: ["vertical_pull"], fallbackPatterns: ["horizontal_pull"], accessoryBias: true },
      { id: "upper-push-2", primaryPatterns: ["vertical_push"], fallbackPatterns: ["incline_push"], accessoryBias: true },
      { id: "upper-arms", primaryPatterns: ["elbow_flexion", "elbow_extension"], fallbackPatterns: ["abduction"], accessoryBias: true },
    ];
    if (legFocus && (durationMinutes ?? 60) >= 45) {
      slots.push({ id: "upper-leg-focus", primaryPatterns: ["single_leg", "hip_extension"], fallbackPatterns: ["squat"], preferredMuscles: ["legs", "glutes"], accessoryBias: true });
    }
    return slots;
  }

  return [
    { id: "fb-lower-main", primaryPatterns: ["squat"], fallbackPatterns: ["single_leg", "hinge"], requireCompound: true },
    { id: "fb-push-main", primaryPatterns: ["horizontal_push", "incline_push"], fallbackPatterns: ["vertical_push"], requireCompound: true },
    { id: "fb-pull-main", primaryPatterns: ["horizontal_pull", "vertical_pull"], fallbackPatterns: ["vertical_pull"], requireCompound: true },
    { id: "fb-hinge", primaryPatterns: ["hinge"], fallbackPatterns: ["single_leg"], accessoryBias: true },
    { id: "fb-core", primaryPatterns: ["isometric"], fallbackPatterns: ["single_leg"], preferredMuscles: ["core"], accessoryBias: true },
  ];
}

function scoreExerciseForSlot(input: {
  exercise: Exercise;
  slot: DaySlot;
  usedNames: Set<string>;
  usedPatterns: Map<string, number>;
  likedExercises: string[];
  focusAreas: string[];
  preferredEquipment: Set<string>;
}) {
  const { exercise, slot, usedNames, usedPatterns, likedExercises, focusAreas, preferredEquipment } = input;

  if (usedNames.has(exercise.name)) {
    return Number.NEGATIVE_INFINITY;
  }

  const inPrimary = slot.primaryPatterns.includes(exercise.movementPattern);
  const inFallback = slot.fallbackPatterns.includes(exercise.movementPattern);
  const inGlobalFallback = FALLBACK_PATTERNS.includes(exercise.movementPattern);
  if (!inPrimary && !inFallback && !inGlobalFallback) {
    return Number.NEGATIVE_INFINITY;
  }

  let score = inPrimary ? 100 : inFallback ? 72 : 54;

  if (slot.requireCompound) {
    score += exercise.isCompound ? 14 : -18;
  }
  if (slot.accessoryBias) {
    score += exercise.isCompound ? -6 : 6;
  }

  score += exercisePreferenceScore(exercise.name, likedExercises) * 0.35;

  if (slot.preferredMuscles?.includes(exercise.muscleGroup)) {
    score += 16;
  }

  for (const focusArea of focusAreas) {
    const mapped = FOCUS_MUSCLE_MAP[focusArea] ?? [];
    if (mapped.includes(exercise.muscleGroup)) {
      score += 12;
    }
  }

  if (preferredEquipment.has(exercise.equipment.toLowerCase())) {
    score += 7;
  }

  const repeatedPatternCount = usedPatterns.get(exercise.movementPattern) ?? 0;
  if (repeatedPatternCount > 0) {
    score -= repeatedPatternCount * 10;
  }

  return score;
}

function pickExerciseForSlot(input: {
  exercises: Exercise[];
  slot: DaySlot;
  usedNames: Set<string>;
  usedPatterns: Map<string, number>;
  likedExercises: string[];
  focusAreas: string[];
  preferredEquipment: Set<string>;
}) {
  const scored = input.exercises
    .map((exercise) => ({
      exercise,
      score: scoreExerciseForSlot({
        exercise,
        slot: input.slot,
        usedNames: input.usedNames,
        usedPatterns: input.usedPatterns,
        likedExercises: input.likedExercises,
        focusAreas: input.focusAreas,
        preferredEquipment: input.preferredEquipment,
      }),
    }))
    .filter((entry) => Number.isFinite(entry.score))
    .sort((first, second) => {
      if (second.score !== first.score) {
        return second.score - first.score;
      }
      return first.exercise.name.localeCompare(second.exercise.name);
    });

  return scored[0]?.exercise ?? null;
}

function restGuidance(exercise: Exercise) {
  return exercise.isCompound ? "Rest 2-3 min between sets" : "Rest 60-90 sec between sets";
}

function basePrescription(mode: TrainingMode, exercise: Exercise) {
  if (mode === "rehab") {
    return {
      prescribedSets: exercise.isCompound ? 2 : 2,
      prescribedRepRange: exercise.isCompound ? "6-10" : "10-15",
      prescribedRpe: 6.5,
    };
  }

  if (mode === "strength") {
    return {
      prescribedSets: exercise.isCompound ? 4 : 3,
      prescribedRepRange: exercise.isCompound ? "3-6" : "6-10",
      prescribedRpe: exercise.isCompound ? 7.8 : 7.5,
    };
  }

  if (mode === "endurance") {
    return {
      prescribedSets: exercise.isCompound ? 3 : 2,
      prescribedRepRange: exercise.isCompound ? "10-15" : "12-20",
      prescribedRpe: 7,
    };
  }

  return {
    prescribedSets: exercise.isCompound ? 3 : 3,
    prescribedRepRange: exercise.isCompound ? "6-10" : "10-15",
    prescribedRpe: exercise.isCompound ? 7.6 : 8,
  };
}

function adjustPrescriptionForContext(input: {
  prescription: PlannedExercise;
  exercise: Exercise;
  mode: TrainingMode;
  durationMinutes?: number;
  painAware: boolean;
}) {
  const adjusted = { ...input.prescription };
  const duration = input.durationMinutes ?? 60;

  if (duration <= 40 && !input.exercise.isCompound) {
    adjusted.prescribedSets = Math.max(1, adjusted.prescribedSets - 1);
  }
  if (duration >= 70 && input.mode === "hypertrophy" && input.exercise.isCompound) {
    adjusted.prescribedSets = Math.min(5, adjusted.prescribedSets + 1);
  }

  if (input.painAware || input.mode === "rehab") {
    adjusted.prescribedRpe = Math.min(adjusted.prescribedRpe, 7.5);
    adjusted.prescribedSets = Math.min(adjusted.prescribedSets, input.exercise.isCompound ? 3 : 3);
    const parsed = parseRepRange(adjusted.prescribedRepRange);
    if (parsed && parsed.min < 6) {
      adjusted.prescribedRepRange = "6-10";
    }
  }

  adjusted.prescribedSets = clamp(adjusted.prescribedSets, 1, 8);
  adjusted.prescribedRpe = clamp(adjusted.prescribedRpe, 5, 9.5);

  const normalizedRep = normalizeRepRange(adjusted.prescribedRepRange);
  adjusted.prescribedRepRange = normalizedRep ?? (input.mode === "strength" ? "4-6" : "6-10");

  return adjusted;
}

function totalPlannedSets(exercises: PlannedExercise[]) {
  return exercises.reduce((sum, exercise) => sum + exercise.prescribedSets, 0);
}

function fitPlanToSetBudget(input: {
  exercises: Array<PlannedExercise & { isCompound: boolean }>;
  setBudget: number;
}) {
  const planned = [...input.exercises];
  let totalSets = planned.reduce((sum, exercise) => sum + exercise.prescribedSets, 0);

  for (let i = planned.length - 1; i >= 0 && totalSets > input.setBudget; i -= 1) {
    const minimumSets = planned[i].isCompound ? 2 : 1;
    if (planned[i].prescribedSets > minimumSets) {
      planned[i] = {
        ...planned[i],
        prescribedSets: planned[i].prescribedSets - 1,
      };
      totalSets -= 1;
      i = Math.min(i + 1, planned.length - 1);
    }
  }

  while (totalSets > input.setBudget && planned.length > 3) {
    const removed = planned.pop();
    if (!removed) {
      break;
    }
    totalSets -= removed.prescribedSets;
  }

  return planned;
}

function enforceBestPracticeGuards(input: {
  exercises: Array<PlannedExercise & { isCompound: boolean }>;
  mode: TrainingMode;
  painAware: boolean;
  durationMinutes?: number;
}) {
  let planned = [...input.exercises];

  const firstCompoundIndex = planned.findIndex((exercise) => exercise.isCompound);
  if (firstCompoundIndex > 0) {
    const [compound] = planned.splice(firstCompoundIndex, 1);
    planned = [compound, ...planned];
  }

  const duration = input.durationMinutes ?? 60;
  const targetMinSets = input.mode === "rehab" || input.painAware ? 6 : duration <= 40 ? 7 : 9;
  const currentTotal = totalPlannedSets(planned);

  if (currentTotal < targetMinSets && planned.length > 0) {
    let idx = 0;
    let total = currentTotal;
    while (total < targetMinSets) {
      planned[idx] = {
        ...planned[idx],
        prescribedSets: clamp(planned[idx].prescribedSets + 1, 1, planned[idx].isCompound ? 5 : 4),
      };
      total = totalPlannedSets(planned);
      idx = (idx + 1) % planned.length;
      if (idx === 0 && total === currentTotal) {
        break;
      }
    }
  }

  return planned;
}

function buildDayPlan(input: {
  day: ScheduledDay;
  allExercises: Exercise[];
  goalProfile: GoalProfile;
  ragSnippets: string[];
}) {
  const mode = resolveTrainingMode(input.goalProfile);
  const painAware = hasPainSignals(input.goalProfile);
  const preferredEquipment = getPreferredEquipment(input.goalProfile);

  const slots = splitBlueprint(input.day.splitLabel, input.goalProfile.focusAreas, input.day.durationMinutes);
  const maxExercises = exerciseCountForDuration(input.day.durationMinutes);
  const selected: Array<{ exercise: Exercise; slot: DaySlot }> = [];
  const usedNames = new Set<string>();
  const usedPatterns = new Map<string, number>();

  for (const slot of slots) {
    if (selected.length >= maxExercises) {
      break;
    }

    const candidate = pickExerciseForSlot({
      exercises: input.allExercises,
      slot,
      usedNames,
      usedPatterns,
      likedExercises: input.goalProfile.likedExercises,
      focusAreas: input.goalProfile.focusAreas,
      preferredEquipment,
    });

    if (!candidate) {
      continue;
    }

    selected.push({ exercise: candidate, slot });
    usedNames.add(candidate.name);
    usedPatterns.set(candidate.movementPattern, (usedPatterns.get(candidate.movementPattern) ?? 0) + 1);
  }

  if (selected.length === 0) {
    const fallback = input.allExercises[0];
    if (fallback) {
      selected.push({
        exercise: fallback,
        slot: {
          id: "fallback",
          primaryPatterns: [fallback.movementPattern],
          fallbackPatterns: FALLBACK_PATTERNS,
        },
      });
    }
  }

  const preliminary = selected.map(({ exercise }) => {
    const base = basePrescription(mode, exercise);
    const adjusted = adjustPrescriptionForContext({
      prescription: {
        exerciseName: exercise.name,
        ...base,
      },
      exercise,
      mode,
      durationMinutes: input.day.durationMinutes,
      painAware,
    });

    const noteParts = [restGuidance(exercise)];
    if (painAware || mode === "rehab") {
      noteParts.push("Keep 2-4 reps in reserve and stay pain <= 3/10");
    }

    return {
      ...adjusted,
      notes: noteParts.join(". "),
      isCompound: exercise.isCompound,
    };
  });

  const budgetFitted = fitPlanToSetBudget({
    exercises: preliminary,
    setBudget: setBudgetForDuration(input.day.durationMinutes, mode),
  });

  const qualityGuarded = enforceBestPracticeGuards({
    exercises: budgetFitted,
    mode,
    painAware,
    durationMinutes: input.day.durationMinutes,
  });

  const cautionNote = input.ragSnippets.length > 0 ? `Safety note: ${input.ragSnippets[0].slice(0, 120)}` : "";

  return qualityGuarded.map((exercise, index) => ({
    exerciseName: exercise.exerciseName,
    prescribedSets: exercise.prescribedSets,
    prescribedRepRange: exercise.prescribedRepRange,
    prescribedRpe: exercise.prescribedRpe,
    notes:
      index === 0 && cautionNote
        ? `${exercise.notes}. ${cautionNote}`
        : exercise.notes,
  }));
}

const llmWorkoutSchema = z.object({
  dayPlans: z.array(
    z.object({
      dayOfWeek: z.number().int().min(0).max(6),
      exercises: z.array(
        z.object({
          exerciseName: z.string().min(1),
          prescribedSets: z.number().int().min(1).max(8),
          prescribedRepRange: z.string().min(3),
          prescribedRpe: z.number().min(5).max(9.5),
          notes: z.string().optional(),
        }),
      ),
    }),
  ),
});

function normalizeExerciseKey(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function fuzzyFindExercise(name: string, byExactName: Map<string, Exercise>, exercises: Exercise[]) {
  const exact = byExactName.get(name.toLowerCase());
  if (exact) return exact;
  const normalized = normalizeExerciseKey(name);
  return exercises.find((e) => normalizeExerciseKey(e.name) === normalized) ?? null;
}

function sanitizeLlmDayPlans(
  llmDayPlans: z.infer<typeof llmWorkoutSchema>["dayPlans"],
  deterministic: WorkoutCoachAgentOutput["dayPlans"],
  availableExercises: Exercise[],
  input: WorkoutCoachAgentInput,
) {
  const byAvailableName = new Map(availableExercises.map((exercise) => [exercise.name.toLowerCase(), exercise]));
  const byLlmDay = new Map(llmDayPlans.map((dayPlan) => [dayPlan.dayOfWeek, dayPlan]));
  const mode = resolveTrainingMode(input.goalProfile);
  const painAware = hasPainSignals(input.goalProfile);

  return deterministic.map((dayPlan) => {
    const llmDay = byLlmDay.get(dayPlan.dayOfWeek);
    if (!llmDay) {
      return dayPlan;
    }

    const scheduledDay = input.scheduledDays.find((day) => day.dayOfWeek === dayPlan.dayOfWeek);
    const sanitizedExercises = llmDay.exercises
      .map((exercise) => {
        const available = fuzzyFindExercise(exercise.exerciseName, byAvailableName, availableExercises);
        if (!available) {
          return null;
        }

        const normalizedRepRange = normalizeRepRange(exercise.prescribedRepRange);
        if (!normalizedRepRange) {
          return null;
        }

        const adjusted = adjustPrescriptionForContext({
          prescription: {
            exerciseName: available.name,
            prescribedSets: clamp(exercise.prescribedSets, 1, 8),
            prescribedRepRange: normalizedRepRange,
            prescribedRpe: clamp(exercise.prescribedRpe, 5, 9.5),
            notes: exercise.notes?.trim() || undefined,
          },
          exercise: available,
          mode,
          durationMinutes: scheduledDay?.durationMinutes,
          painAware,
        });

        const notes = exercise.notes?.trim();
        const sanitized: PlannedExercise & { isCompound: boolean } = {
          ...adjusted,
          isCompound: available.isCompound,
        };
        if (notes) {
          sanitized.notes = notes;
        }
        return sanitized;
      })
      .filter((exercise): exercise is PlannedExercise & { isCompound: boolean } => exercise !== null);

    if (sanitizedExercises.length === 0) {
      return dayPlan;
    }

    const qualityGuarded = enforceBestPracticeGuards({
      exercises: fitPlanToSetBudget({
        exercises: sanitizedExercises,
        setBudget: setBudgetForDuration(scheduledDay?.durationMinutes, mode),
      }),
      mode,
      painAware,
      durationMinutes: scheduledDay?.durationMinutes,
    });

    return {
      ...dayPlan,
      exercises: qualityGuarded.slice(0, 8).map((exercise) => ({
        exerciseName: exercise.exerciseName,
        prescribedSets: exercise.prescribedSets,
        prescribedRepRange: exercise.prescribedRepRange,
        prescribedRpe: exercise.prescribedRpe,
        notes: exercise.notes,
      })),
    };
  });
}

function addExerciseToPool(pool: Exercise[], seen: Set<string>, exercise: Exercise | null | undefined) {
  if (!exercise) {
    return;
  }
  const key = exercise.name.toLowerCase();
  if (seen.has(key)) {
    return;
  }
  seen.add(key);
  pool.push(exercise);
}

function scoreExerciseForWeek(input: {
  exercise: Exercise;
  scheduledDays: ScheduledDay[];
  goalProfile: GoalProfile;
}) {
  const { exercise, scheduledDays, goalProfile } = input;
  let score = exercisePreferenceScore(exercise.name, goalProfile.likedExercises) * 0.3;

  for (const focusArea of goalProfile.focusAreas) {
    const mapped = FOCUS_MUSCLE_MAP[focusArea] ?? [];
    if (mapped.includes(exercise.muscleGroup)) {
      score += 8;
    }
  }

  if (exercise.isCompound) {
    score += 1.5;
  }

  for (const day of scheduledDays) {
    if (day.isRestDay) {
      continue;
    }
    const slots = splitBlueprint(day.splitLabel, goalProfile.focusAreas, day.durationMinutes);
    for (const slot of slots) {
      if (slot.primaryPatterns.includes(exercise.movementPattern)) {
        score += 6;
      } else if (slot.fallbackPatterns.includes(exercise.movementPattern)) {
        score += 3;
      } else if (FALLBACK_PATTERNS.includes(exercise.movementPattern)) {
        score += 1;
      }

      if (slot.preferredMuscles?.includes(exercise.muscleGroup)) {
        score += 4;
      }
      if (slot.requireCompound && exercise.isCompound) {
        score += 1;
      }
    }
  }

  return score;
}

export function buildLlmExercisePool(input: {
  goalProfile: GoalProfile;
  scheduledDays: ScheduledDay[];
  candidateExercises: Exercise[];
  deterministicDayPlans: WorkoutCoachAgentOutput["dayPlans"];
}) {
  const { goalProfile, scheduledDays, candidateExercises, deterministicDayPlans } = input;
  const byName = new Map(candidateExercises.map((exercise) => [exercise.name.toLowerCase(), exercise]));
  const pool: Exercise[] = [];
  const seen = new Set<string>();

  const deterministicExercises = deterministicDayPlans.flatMap((dayPlan) => dayPlan.exercises);
  for (const planned of deterministicExercises) {
    addExerciseToPool(pool, seen, byName.get(planned.exerciseName.toLowerCase()));
  }

  const scoredExercises = candidateExercises
    .map((exercise) => ({
      exercise,
      score: scoreExerciseForWeek({
        exercise,
        scheduledDays,
        goalProfile,
      }),
    }))
    .sort((left, right) => right.score - left.score || left.exercise.name.localeCompare(right.exercise.name));

  for (const planned of deterministicExercises) {
    const current = byName.get(planned.exerciseName.toLowerCase());
    if (!current) {
      continue;
    }

    const alternatives = scoredExercises
      .filter(({ exercise }) => exercise.name !== current.name)
      .filter(
        ({ exercise }) =>
          exercise.movementPattern === current.movementPattern || exercise.muscleGroup === current.muscleGroup,
      )
      .slice(0, 1);

    for (const alternative of alternatives) {
      addExerciseToPool(pool, seen, alternative.exercise);
      if (pool.length >= MAX_LLM_EXERCISES) {
        return pool;
      }
    }
  }

  for (const { exercise } of scoredExercises) {
    addExerciseToPool(pool, seen, exercise);
    if (pool.length >= MAX_LLM_EXERCISES) {
      break;
    }
  }

  return pool;
}

function serializeLlmExerciseLibrary(exercises: Exercise[]) {
  return exercises.map((exercise) => ({
    name: exercise.name,
    movementPattern: exercise.movementPattern,
    muscleGroup: exercise.muscleGroup,
    equipment: exercise.equipment,
    isCompound: exercise.isCompound,
  }));
}

function serializeWorkoutDraft(dayPlans: WorkoutCoachAgentOutput["dayPlans"]) {
  return dayPlans.map((dayPlan) => ({
    dayOfWeek: dayPlan.dayOfWeek,
    exercises: dayPlan.exercises.map((exercise) => ({
      exerciseName: exercise.exerciseName,
      prescribedSets: exercise.prescribedSets,
      prescribedRepRange: exercise.prescribedRepRange,
      prescribedRpe: exercise.prescribedRpe,
    })),
  }));
}

export function buildWorkoutDayPlansDeterministic(input: WorkoutCoachAgentInput) {
  const candidateExercises = buildCandidateExerciseLibrary(input.goalProfile, input.availableExercises);

  return input.scheduledDays
    .filter((day) => !day.isRestDay)
    .map((day) => ({
      dayOfWeek: day.dayOfWeek,
      exercises: buildDayPlan({
        day,
        allExercises: candidateExercises,
        goalProfile: input.goalProfile,
        ragSnippets: input.ragSnippets,
      }),
    }));
}

export class WorkoutCoachAgent extends BaseAgent<WorkoutCoachAgentInput, WorkoutCoachAgentOutput> {
  constructor() {
    super("WorkoutCoachAgent");
  }

  async execute(_userId: string, input: WorkoutCoachAgentInput): Promise<WorkoutCoachAgentOutput> {
    const candidateExercises = buildCandidateExerciseLibrary(input.goalProfile, input.availableExercises);
    const deterministicDayPlans = input.scheduledDays
      .filter((day) => !day.isRestDay)
      .map((day) => ({
        dayOfWeek: day.dayOfWeek,
        exercises: buildDayPlan({
          day,
          allExercises: candidateExercises,
          goalProfile: input.goalProfile,
          ragSnippets: input.ragSnippets,
        }),
      }));
    if (!shouldUseLlmRefinement()) {
      return {
        dayPlans: deterministicDayPlans,
        requestExecution: deterministicExecution(),
      };
    }

    const llmExercisePool = buildLlmExercisePool({
      goalProfile: input.goalProfile,
      scheduledDays: input.scheduledDays,
      candidateExercises,
      deterministicDayPlans,
    });

    const userPromptLines = [
      "Return JSON only.",
      `Goal profile: ${JSON.stringify(input.goalProfile)}`,
      `Scheduled days: ${JSON.stringify(input.scheduledDays.map((day) => ({
        dayOfWeek: day.dayOfWeek,
        splitLabel: day.splitLabel,
        durationMinutes: day.durationMinutes,
      })))}`,
      `Filtered exercise library: ${JSON.stringify(serializeLlmExerciseLibrary(llmExercisePool))}`,
      `Deterministic draft: ${JSON.stringify(serializeWorkoutDraft(deterministicDayPlans))}`,
      "Keep the plan close to the deterministic draft size and omit notes unless they are truly needed.",
      "Return shape: { dayPlans: [{ dayOfWeek, exercises: [{ exerciseName, prescribedSets, prescribedRepRange, prescribedRpe, notes? }] }] }",
    ];
    if (input.critiques && input.critiques.length > 0) {
      userPromptLines.splice(
        1,
        0,
        `User preferences and past feedback (apply these when selecting exercises and structure):\n${input.critiques.map((c) => `- ${c}`).join("\n")}`,
      );
    }
    const llmPlan = await generateStructuredOutputWithTrace({
      promptFileName: "workout-coach-agent.md",
      userPrompt: userPromptLines.join("\n"),
      schema: llmWorkoutSchema,
      temperature: 0.1,
      maxOutputTokens: 1400,
    });

    if (!llmPlan.data) {
      return {
        dayPlans: deterministicDayPlans,
        requestExecution: llmPlan.requestExecution,
      };
    }

    return {
      dayPlans: sanitizeLlmDayPlans(
        llmPlan.data.dayPlans,
        deterministicDayPlans,
        input.availableExercises,
        input,
      ),
      requestExecution: llmPlan.requestExecution,
    };
  }
}
