import type { Exercise } from "@prisma/client";
import { z } from "zod";
import { BaseAgent } from "@/lib/agents/base";
import { deterministicExecution } from "@/lib/agents/execution";
import type {
  SessionPlanExerciseContract,
  SessionTuningAgentInput,
  SessionTuningAgentOutput,
} from "@/lib/agents/contracts";
import { shouldUseLlmRefinement } from "@/lib/agents/runtime";
import { generateStructuredOutputWithTrace } from "@/lib/llm/structured";

const MUSCLE_ALIASES: Record<string, string[]> = {
  legs: ["legs", "quads", "hamstrings", "glutes", "calves", "lower body"],
  chest: ["chest", "pecs"],
  back: ["back", "lats", "mid back"],
  shoulders: ["shoulders", "delts"],
  arms: ["arms", "biceps", "triceps"],
  core: ["core", "abs"],
  posterior_chain: ["posterior chain", "hinge", "glutes", "hamstrings", "back"],
};

const DIFFICULTY_SUBSTITUTIONS: Record<
  string,
  {
    easier?: string[];
    harder?: string[];
  }
> = {
  "chin up": {
    easier: ["Band-Assisted Chin-Up", "Lat Pulldown", "Resistance Band Row"],
  },
  "pull up": {
    easier: ["Band-Assisted Pull-Up", "Lat Pulldown", "Resistance Band Row"],
  },
  "lat pulldown": {
    harder: ["Chin-Up", "Pull-Up"],
    easier: ["Resistance Band Row", "Straight-Arm Pulldown"],
  },
  dips: {
    easier: ["Push-Up", "Dumbbell Bench Press", "Triceps Pushdown"],
  },
  "push up": {
    harder: ["Weighted Push-Up", "Bench Press"],
    easier: ["Resistance Band Chest Press", "Cable Fly"],
  },
  "goblet squat": {
    harder: ["Front Squat", "Back Squat"],
    easier: ["Leg Press", "Hack Squat"],
  },
};

type DifficultyDirection = "easier" | "harder";

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function normalizeExerciseKey(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function parseTargetMuscles(instruction: string) {
  const normalized = instruction.toLowerCase();
  const targets = new Set<string>();

  for (const [muscle, aliases] of Object.entries(MUSCLE_ALIASES)) {
    if (aliases.some((alias) => normalized.includes(alias))) {
      targets.add(muscle);
    }
  }

  return Array.from(targets);
}

function parseDifficultyDirection(instruction: string): DifficultyDirection | null {
  const normalized = instruction.toLowerCase();
  const easier = /(easier|too hard|can't|cannot|struggling|lighter|regress|regression|simpler)/.test(normalized);
  const harder = /(harder|too easy|progression|progress|advanced|more challenging|challenge me)/.test(normalized);

  if (easier && !harder) {
    return "easier";
  }
  if (harder && !easier) {
    return "harder";
  }
  return null;
}

function inferSwapIntent(instruction: string) {
  const normalized = instruction.toLowerCase();
  return /(swap|replace|substitute|instead|alternative|too hard|too easy|harder|easier)/.test(normalized);
}

function movementScoreForSplit(exercise: Exercise, splitLabel: string | null | undefined) {
  const split = (splitLabel ?? "").toLowerCase();
  if (split.includes("push")) {
    return ["chest", "shoulders", "triceps"].includes(exercise.muscleGroup) ? 3 : 0;
  }
  if (split.includes("pull")) {
    return ["back", "biceps", "posterior_chain"].includes(exercise.muscleGroup) ? 3 : 0;
  }
  if (split.includes("leg") || split.includes("lower")) {
    return ["legs", "hamstrings", "glutes", "posterior_chain"].includes(exercise.muscleGroup) ? 3 : 0;
  }
  if (split.includes("upper")) {
    return ["chest", "shoulders", "back", "biceps", "triceps"].includes(exercise.muscleGroup) ? 2 : 0;
  }
  return 0;
}

function pickExerciseToAdd(
  availableExercises: Exercise[],
  currentExercises: SessionPlanExerciseContract[],
  targetMuscles: string[],
  splitLabel?: string | null,
) {
  const existing = new Set(currentExercises.map((exercise) => exercise.exerciseName.toLowerCase()));
  const scored = availableExercises
    .filter((exercise) => !existing.has(exercise.name.toLowerCase()))
    .map((exercise) => {
      const muscleScore = targetMuscles.includes(exercise.muscleGroup) ? 5 : 0;
      const splitScore = movementScoreForSplit(exercise, splitLabel);
      const compoundScore = exercise.isCompound ? 1 : 0;
      return {
        exercise,
        score: muscleScore + splitScore + compoundScore,
      };
    })
    .sort((a, b) => b.score - a.score);

  return scored[0]?.exercise ?? null;
}

function toPlannedExercise(exercise: Exercise): SessionPlanExerciseContract {
  return {
    exerciseName: exercise.name,
    prescribedSets: exercise.isCompound ? 3 : 2,
    prescribedRepRange: exercise.isCompound ? "6-10" : "10-15",
    prescribedRpe: exercise.isCompound ? 7.5 : 8,
  };
}

function estimateDifficulty(exercise: Exercise) {
  let score = 0;

  if (exercise.isCompound) {
    score += 2.2;
  } else {
    score += 0.8;
  }

  const equipment = exercise.equipment.toLowerCase();
  if (equipment.includes("bodyweight")) {
    score += 1.2;
  } else if (equipment.includes("barbell")) {
    score += 1.0;
  } else if (equipment.includes("dumbbells")) {
    score += 0.6;
  } else if (equipment.includes("machine")) {
    score -= 0.7;
  } else if (equipment.includes("cable")) {
    score -= 0.4;
  } else if (equipment.includes("resistance bands")) {
    score -= 0.8;
  }

  const name = exercise.name.toLowerCase();
  if (name.includes("weighted")) {
    score += 1.4;
  }
  if (name.includes("assisted") || name.includes("band-assisted")) {
    score -= 2.3;
  }
  if (name.includes("pull-up") || name.includes("chin-up")) {
    score += 1.8;
  }
  if (name.includes("dip")) {
    score += 1.0;
  }
  if (name.includes("lat pulldown")) {
    score -= 0.2;
  }

  return score;
}

function findExerciseByName(availableExercises: Exercise[], name: string) {
  const key = normalizeExerciseKey(name);
  return availableExercises.find((exercise) => normalizeExerciseKey(exercise.name) === key) ?? null;
}

function findMentionedPlanIndices(plan: SessionPlanExerciseContract[], instruction: string) {
  const normalizedInstruction = normalizeExerciseKey(instruction);
  const indices: number[] = [];

  plan.forEach((exercise, index) => {
    const key = normalizeExerciseKey(exercise.exerciseName);
    if (key && normalizedInstruction.includes(key)) {
      indices.push(index);
    }
  });

  return indices;
}

function pickIndicesForDifficultySwap(
  plan: SessionPlanExerciseContract[],
  instruction: string,
  direction: DifficultyDirection,
  targetMuscles: string[],
  availableExercises: Exercise[],
) {
  const byMention = findMentionedPlanIndices(plan, instruction);
  if (byMention.length > 0) {
    return byMention.slice(0, 2);
  }

  const withLibrary = plan
    .map((exercise, index) => ({
      index,
      planExercise: exercise,
      libraryExercise:
        availableExercises.find(
          (candidate) => normalizeExerciseKey(candidate.name) === normalizeExerciseKey(exercise.exerciseName),
        ) ?? null,
    }))
    .filter((item) => item.libraryExercise);

  const filteredByMuscle =
    targetMuscles.length > 0
      ? withLibrary.filter((item) => targetMuscles.includes(item.libraryExercise!.muscleGroup))
      : withLibrary;

  if (filteredByMuscle.length === 0) {
    return [];
  }

  const sorted = [...filteredByMuscle].sort((a, b) => {
    const left = estimateDifficulty(a.libraryExercise!);
    const right = estimateDifficulty(b.libraryExercise!);
    return direction === "easier" ? right - left : left - right;
  });

  return [sorted[0].index];
}

function pickDifficultySubstitute(
  currentExercise: Exercise,
  direction: DifficultyDirection,
  plan: SessionPlanExerciseContract[],
  availableExercises: Exercise[],
  splitLabel?: string | null,
) {
  const existingNames = new Set(plan.map((exercise) => normalizeExerciseKey(exercise.exerciseName)));
  const currentKey = normalizeExerciseKey(currentExercise.name);
  const preferred = DIFFICULTY_SUBSTITUTIONS[currentKey]?.[direction] ?? [];

  for (const name of preferred) {
    const found = findExerciseByName(availableExercises, name);
    if (!found) {
      continue;
    }
    if (normalizeExerciseKey(found.name) === currentKey) {
      continue;
    }
    if (!existingNames.has(normalizeExerciseKey(found.name))) {
      return found;
    }
  }

  const currentDifficulty = estimateDifficulty(currentExercise);
  const scored = availableExercises
    .filter((candidate) => normalizeExerciseKey(candidate.name) !== currentKey)
    .map((candidate) => {
      const samePattern = candidate.movementPattern === currentExercise.movementPattern;
      const sameMuscle = candidate.muscleGroup === currentExercise.muscleGroup;
      const diffDelta =
        direction === "easier"
          ? currentDifficulty - estimateDifficulty(candidate)
          : estimateDifficulty(candidate) - currentDifficulty;
      const relevance = (samePattern ? 4 : 0) + (sameMuscle ? 3 : 0) + movementScoreForSplit(candidate, splitLabel);
      const duplicatePenalty = existingNames.has(normalizeExerciseKey(candidate.name)) ? 1.5 : 0;
      return {
        candidate,
        score: relevance + diffDelta - duplicatePenalty,
        diffDelta,
      };
    })
    .filter((entry) => entry.diffDelta > 0.3)
    .sort((a, b) => b.score - a.score);

  return scored[0]?.candidate ?? null;
}

function applyDifficultySubstitutions(
  plan: SessionPlanExerciseContract[],
  input: SessionTuningAgentInput,
  targetMuscles: string[],
  direction: DifficultyDirection,
) {
  const summary: string[] = [];
  const nextPlan = [...plan];
  const indices = pickIndicesForDifficultySwap(
    nextPlan,
    input.instruction,
    direction,
    targetMuscles,
    input.availableExercises,
  );

  for (const index of indices) {
    const current = nextPlan[index];
    const currentLibrary = findExerciseByName(input.availableExercises, current.exerciseName);
    if (!currentLibrary) {
      continue;
    }
    const replacement = pickDifficultySubstitute(
      currentLibrary,
      direction,
      nextPlan,
      input.availableExercises,
      input.splitLabel,
    );
    if (!replacement) {
      continue;
    }

    const replacementTemplate = toPlannedExercise(replacement);
    nextPlan[index] = {
      exerciseName: replacement.name,
      prescribedSets:
        direction === "easier"
          ? clamp(Math.min(current.prescribedSets, replacementTemplate.prescribedSets), 1, 8)
          : clamp(Math.max(current.prescribedSets, replacementTemplate.prescribedSets), 1, 8),
      prescribedRepRange: replacementTemplate.prescribedRepRange,
      prescribedRpe:
        direction === "easier"
          ? clamp(Math.min(current.prescribedRpe, replacementTemplate.prescribedRpe), 5, 9.5)
          : clamp(Math.max(current.prescribedRpe, replacementTemplate.prescribedRpe), 5, 9.5),
      notes:
        direction === "easier"
          ? `Regression from ${current.exerciseName} based on current difficulty feedback.`
          : `Progression from ${current.exerciseName} based on readiness feedback.`,
    };
    summary.push(`Swapped ${current.exerciseName} -> ${replacement.name} (${direction}).`);
  }

  return {
    updatedExercises: nextPlan,
    summaryLines: summary,
  };
}

function inferAddCount(instruction: string) {
  const normalized = instruction.toLowerCase();
  const withNumber = normalized.match(/(?:add|another|extra)\s+(\d+)/);
  if (withNumber) {
    return clamp(Number(withNumber[1]), 1, 4);
  }
  if (/(add|more|another|extra)/.test(normalized)) {
    return 1;
  }
  return 0;
}

function inferRemoveCount(instruction: string) {
  const normalized = instruction.toLowerCase();
  const withNumber = normalized.match(/(?:remove|less|fewer)\s+(\d+)/);
  if (withNumber) {
    return clamp(Number(withNumber[1]), 1, 4);
  }
  if (/(remove|less|fewer)/.test(normalized)) {
    return 1;
  }
  return 0;
}

function adjustVolumeByInstruction(
  plan: SessionPlanExerciseContract[],
  instruction: string,
  targetMuscles: string[],
  availableExercises: Exercise[],
) {
  const normalized = instruction.toLowerCase();
  const intense = /(harder|more intense|more volume)/.test(normalized);
  const easier = /(easier|lighter|shorter|less volume)/.test(normalized);

  if (!intense && !easier) {
    return plan;
  }

  return plan.map((exercise) => {
    const matchedExercise = availableExercises.find(
      (candidate) => candidate.name.toLowerCase() === exercise.exerciseName.toLowerCase(),
    );
    const muscle = matchedExercise?.muscleGroup;
    const targetMatch = targetMuscles.length === 0 || (muscle ? targetMuscles.includes(muscle) : false);
    if (!targetMatch) {
      return exercise;
    }
    return {
      ...exercise,
      prescribedSets: intense
        ? clamp(exercise.prescribedSets + 1, 1, 6)
        : clamp(exercise.prescribedSets - 1, 1, 6),
      prescribedRpe: intense
        ? clamp(exercise.prescribedRpe + 0.5, 6, 9)
        : clamp(exercise.prescribedRpe - 0.5, 6, 9),
    };
  });
}

function removeExercises(
  plan: SessionPlanExerciseContract[],
  count: number,
  targetMuscles: string[],
  availableExercises: Exercise[],
) {
  let remaining = [...plan];
  let toRemove = count;
  while (toRemove > 0 && remaining.length > 1) {
    const idx = remaining.findLastIndex((exercise) => {
      const library = availableExercises.find(
        (candidate) => candidate.name.toLowerCase() === exercise.exerciseName.toLowerCase(),
      );
      return targetMuscles.length === 0 || (library ? targetMuscles.includes(library.muscleGroup) : false);
    });
    if (idx >= 0) {
      remaining.splice(idx, 1);
      toRemove -= 1;
      continue;
    }
    remaining = remaining.slice(0, -1);
    toRemove -= 1;
  }
  return remaining;
}

const llmSessionTuningSchema = z.object({
  updatedExercises: z.array(
    z.object({
      exerciseName: z.string().min(1),
      prescribedSets: z.number().int().min(1).max(8),
      prescribedRepRange: z.string().min(3),
      prescribedRpe: z.number().min(5).max(9.5),
      notes: z.string().optional(),
    }),
  ),
  summary: z.string().min(1).max(300),
});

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

function fuzzyFindInLibrary(name: string, library: Map<string, Exercise>, exercises: Exercise[]) {
  const exact = library.get(name.toLowerCase());
  if (exact) return exact;
  const normalized = normalizeExerciseKey(name);
  return exercises.find((e) => normalizeExerciseKey(e.name) === normalized) ?? null;
}

function sanitizeLlmSessionPlan(
  plan: z.infer<typeof llmSessionTuningSchema>,
  input: SessionTuningAgentInput,
  fallbackSummary: string,
) {
  const library = new Map(input.availableExercises.map((exercise) => [exercise.name.toLowerCase(), exercise]));
  const sanitized = plan.updatedExercises
    .map((exercise) => {
      const found = fuzzyFindInLibrary(exercise.exerciseName, library, input.availableExercises);
      if (!found) {
        return null;
      }
      const normalizedRepRange = normalizeRepRange(exercise.prescribedRepRange);
      if (!normalizedRepRange) {
        return null;
      }
      const sanitizedExercise: SessionPlanExerciseContract = {
        exerciseName: found.name,
        prescribedSets: clamp(exercise.prescribedSets, 1, 8),
        prescribedRepRange: normalizedRepRange,
        prescribedRpe: clamp(exercise.prescribedRpe, 5, 9.5),
      };
      const notes = exercise.notes?.trim();
      if (notes) {
        sanitizedExercise.notes = notes;
      }
      return sanitizedExercise;
    })
    .filter((exercise): exercise is SessionPlanExerciseContract => Boolean(exercise));

  const usedExercises = sanitized.length > 0 ? sanitized : input.currentExercises;
  const summary = sanitized.length === 0
    ? fallbackSummary
    : plan.summary.trim() || fallbackSummary;
  return { updatedExercises: usedExercises, summary };
}

export function tuneSessionPlanDeterministic(input: SessionTuningAgentInput): SessionTuningAgentOutput {
  const targetMuscles = parseTargetMuscles(input.instruction);
  const difficultyDirection = parseDifficultyDirection(input.instruction);
  const hasSwapIntent = inferSwapIntent(input.instruction);
  const addCount = inferAddCount(input.instruction);
  const hasExplicitAddIntent = addCount > 0 || /(include|add in|put in|insert)/.test(input.instruction.toLowerCase());
  let plan = [...input.currentExercises];
  const summaryLines: string[] = [];

  if (difficultyDirection && hasSwapIntent) {
    const swapResult = applyDifficultySubstitutions(plan, input, targetMuscles, difficultyDirection);
    plan = swapResult.updatedExercises;
    summaryLines.push(...swapResult.summaryLines);
  }

  // If the user asks for a specific exercise, prioritize adding it.
  const specificExercise = input.availableExercises.find((exercise) =>
    input.instruction.toLowerCase().includes(exercise.name.toLowerCase()),
  );
  if (
    specificExercise &&
    hasExplicitAddIntent &&
    !plan.some((item) => item.exerciseName.toLowerCase() === specificExercise.name.toLowerCase())
  ) {
    plan.push(toPlannedExercise(specificExercise));
    summaryLines.push(`Added ${specificExercise.name}.`);
  }

  for (let i = 0; i < addCount; i += 1) {
    const candidate = pickExerciseToAdd(input.availableExercises, plan, targetMuscles, input.splitLabel);
    if (!candidate) {
      break;
    }
    plan.push(toPlannedExercise(candidate));
    summaryLines.push(`Added ${candidate.name}.`);
  }

  const removeCount = inferRemoveCount(input.instruction);
  if (removeCount > 0) {
    const before = plan.length;
    plan = removeExercises(plan, removeCount, targetMuscles, input.availableExercises);
    const removed = before - plan.length;
    if (removed > 0) {
      summaryLines.push(`Removed ${removed} exercise${removed > 1 ? "s" : ""}.`);
    }
  }

  const beforeVolume = plan.map((item) => item.prescribedSets).reduce((sum, value) => sum + value, 0);
  plan = adjustVolumeByInstruction(plan, input.instruction, targetMuscles, input.availableExercises);
  const afterVolume = plan.map((item) => item.prescribedSets).reduce((sum, value) => sum + value, 0);
  if (afterVolume !== beforeVolume) {
    summaryLines.push(
      afterVolume > beforeVolume
        ? "Increased working set volume."
        : "Reduced working set volume for easier recovery.",
    );
  }

  if (summaryLines.length === 0) {
    summaryLines.push(
      "No structural changes applied. Try: 'add 1 more leg exercise', 'less shoulder volume', or 'chin-up is too hard, swap it for a regression'.",
    );
  }

  return {
    updatedExercises: plan,
    summary: summaryLines.join(" "),
    requestExecution: deterministicExecution(),
  };
}

export class SessionTuningAgent extends BaseAgent<SessionTuningAgentInput, SessionTuningAgentOutput> {
  constructor() {
    super("SessionTuningAgent");
  }

  async execute(_userId: string, input: SessionTuningAgentInput): Promise<SessionTuningAgentOutput> {
    const deterministic = tuneSessionPlanDeterministic(input);
    if (!shouldUseLlmRefinement()) {
      return deterministic;
    }

    const llmPlan = await generateStructuredOutputWithTrace({
      promptFileName: "session-tuning-agent.md",
      userPrompt: [
        "Return JSON only.",
        `Instruction: ${input.instruction}`,
        `Split label: ${input.splitLabel ?? "unknown"}`,
        ...(input.critiques && input.critiques.length > 0
          ? [
              `Persistent user preferences and past critique (keep these in mind while adjusting the session):\n${input.critiques
                .map((critique) => `- ${critique}`)
                .join("\n")}`,
            ]
          : []),
        `Current plan: ${JSON.stringify(input.currentExercises)}`,
        `Available exercises: ${JSON.stringify(input.availableExercises.map((exercise) => ({
          name: exercise.name,
          muscleGroup: exercise.muscleGroup,
          movementPattern: exercise.movementPattern,
          isCompound: exercise.isCompound,
        })))}`,
        `Deterministic draft: ${JSON.stringify(deterministic)}`,
        "Return shape: { updatedExercises: [{ exerciseName, prescribedSets, prescribedRepRange, prescribedRpe, notes? }], summary }",
      ].join("\n"),
      schema: llmSessionTuningSchema,
    });

    if (!llmPlan.data) {
      return {
        ...deterministic,
        requestExecution: llmPlan.requestExecution,
      };
    }

    return {
      ...sanitizeLlmSessionPlan(llmPlan.data, input, deterministic.summary),
      requestExecution: llmPlan.requestExecution,
    };
  }
}
