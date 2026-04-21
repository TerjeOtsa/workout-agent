import { addDays } from "date-fns";
import { z } from "zod";
import { BaseAgent } from "@/lib/agents/base";
import { deterministicExecution } from "@/lib/agents/execution";
import type { SchedulerAgentInput, SchedulerAgentOutput } from "@/lib/agents/contracts";
import { shouldUseLlmRefinement } from "@/lib/agents/runtime";
import { generateStructuredOutputWithTrace } from "@/lib/llm/structured";

type GoalProfile = SchedulerAgentInput["goalProfile"];

function clampFrequency(value: number) {
  return Math.max(2, Math.min(7, value));
}

function chooseFrequency(goalProfile: GoalProfile) {
  const min = goalProfile.frequencyMin;
  const max = goalProfile.frequencyMax;
  const hasPainSignals = goalProfile.injuries.length > 0 || goalProfile.painMentions.length > 0;
  const rehabGoal = goalProfile.primaryGoals.includes("rehab");

  let frequency = max ?? min ?? 4;
  if (hasPainSignals || rehabGoal) {
    frequency = min ?? frequency;
  }

  if ((goalProfile.sessionMinutes ?? 60) < 35 && frequency > 5) {
    frequency = 5;
  }

  return clampFrequency(frequency);
}

function trainingDaysForFrequency(frequency: number) {
  switch (frequency) {
    case 2:
      return [1, 4];
    case 3:
      return [1, 3, 5];
    case 4:
      return [1, 2, 4, 6];
    case 5:
      return [1, 2, 3, 5, 6];
    case 6:
      return [0, 1, 2, 3, 5, 6];
    case 7:
      return [0, 1, 2, 3, 4, 5, 6];
    default:
      return [1, 3, 5];
  }
}

function splitSequence(goalProfile: GoalProfile, frequency: number) {
  const split = goalProfile.preferredSplit;
  const legFocus = goalProfile.focusAreas.includes("legs") || goalProfile.focusAreas.includes("glutes");

  if (split === "PPL") {
    const base = ["Push", "Pull", "Legs", "Upper", "Legs", "Pull", "Full Body"];
    return base.slice(0, frequency);
  }

  if (split === "UPPER_LOWER") {
    const base = legFocus
      ? ["Lower", "Upper", "Lower", "Upper", "Lower", "Upper", "Full Body"]
      : ["Upper", "Lower", "Upper", "Lower", "Upper", "Lower", "Full Body"];
    return base.slice(0, frequency);
  }

  if (split === "FULL_BODY") {
    const base = Array.from({ length: frequency }, () => "Full Body");
    if (legFocus && frequency >= 4) {
      base[1] = "Lower";
      base[3] = "Lower";
    }
    return base;
  }

  const custom = ["Full Body", "Upper", "Lower", "Full Body", "Upper", "Lower", "Recovery"].slice(0, frequency);
  if (legFocus) {
    const replaceIndex = custom.findIndex((item) => item === "Upper");
    if (replaceIndex >= 0) {
      custom[replaceIndex] = "Lower";
    }
  }
  return custom;
}

function buildFocusLabel(goalProfile: GoalProfile, splitLabel: string, isRestDay: boolean) {
  if (isRestDay) {
    return "Recovery";
  }

  const primary = goalProfile.primaryGoals[0] ?? "hypertrophy";
  const goalTone =
    primary === "strength"
      ? "strength"
      : primary === "endurance"
        ? "work capacity"
        : primary === "rehab"
          ? "symptom-aware quality work"
          : "hypertrophy";

  const legFocus = goalProfile.focusAreas.includes("legs") || goalProfile.focusAreas.includes("glutes");
  if (legFocus && (splitLabel === "Legs" || splitLabel === "Lower")) {
    return `Leg emphasis (${goalTone})`;
  }
  return `${splitLabel} ${goalTone}`;
}

export function buildWeekSchedule(input: SchedulerAgentInput): SchedulerAgentOutput["days"] {
  const frequency = chooseFrequency(input.goalProfile);
  const trainDays = new Set(trainingDaysForFrequency(frequency));
  const splits = splitSequence(input.goalProfile, frequency);
  let splitIndex = 0;

  const preferredDuration = input.goalProfile.sessionMinutes ?? 60;
  const trainingDuration = Math.max(30, Math.min(120, preferredDuration));
  const rehabGoal = input.goalProfile.primaryGoals.includes("rehab");
  const hasPainSignals = input.goalProfile.injuries.length > 0 || input.goalProfile.painMentions.length > 0;

  return Array.from({ length: 7 }, (_, dayOfWeek) => {
    const isTrainingDay = trainDays.has(dayOfWeek);
    const splitLabel = isTrainingDay ? splits[splitIndex++] ?? "Full Body" : "Rest";

    const durationMinutes = isTrainingDay
      ? rehabGoal || hasPainSignals
        ? Math.min(trainingDuration, 60)
        : trainingDuration
      : 20;

    return {
      dayOfWeek,
      date: addDays(input.weekStartDate, dayOfWeek),
      splitLabel,
      focus: buildFocusLabel(input.goalProfile, splitLabel, !isTrainingDay),
      isRestDay: !isTrainingDay,
      durationMinutes,
    };
  });
}

const llmWeekSchema = z.object({
  days: z.array(
    z.object({
      dayOfWeek: z.number().int().min(0).max(6),
      splitLabel: z.string().min(1).max(40),
      focus: z.string().min(1).max(120),
      isRestDay: z.boolean(),
      durationMinutes: z.number().int().min(15).max(180),
    }),
  ).length(7),
});

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function sanitizeLlmWeek(
  llmDays: z.infer<typeof llmWeekSchema>["days"],
  deterministicDays: SchedulerAgentOutput["days"],
) {
  const byLlmDay = new Map(llmDays.map((day) => [day.dayOfWeek, day]));
  return deterministicDays.map((day) => {
    const llmDay = byLlmDay.get(day.dayOfWeek);
    if (!llmDay) {
      return day;
    }
    const splitLabel = llmDay.splitLabel.trim();
    const focus = llmDay.focus.trim();
    if (llmDay.isRestDay) {
      return {
        ...day,
        splitLabel: "Rest",
        focus: "Recovery",
        isRestDay: true,
        durationMinutes: clamp(llmDay.durationMinutes, 15, 60),
      };
    }
    return {
      ...day,
      splitLabel: splitLabel || day.splitLabel,
      focus: focus || day.focus,
      isRestDay: false,
      durationMinutes: clamp(llmDay.durationMinutes, 15, 180),
    };
  });
}

export class SchedulerAgent extends BaseAgent<SchedulerAgentInput, SchedulerAgentOutput> {
  constructor() {
    super("SchedulerAgent");
  }

  async execute(_userId: string, input: SchedulerAgentInput): Promise<SchedulerAgentOutput> {
    const deterministicDays = buildWeekSchedule(input);
    if (!shouldUseLlmRefinement()) {
      return {
        days: deterministicDays,
        requestExecution: deterministicExecution(),
      };
    }

    const llmWeek = await generateStructuredOutputWithTrace({
      promptFileName: "scheduler-agent.md",
      userPrompt: [
        "Return JSON only.",
        `Goal profile: ${JSON.stringify(input.goalProfile)}`,
        ...(input.critiques && input.critiques.length > 0
          ? [
              `User preferences and past feedback (apply when deciding weekly structure):\n${input.critiques
                .map((critique) => `- ${critique}`)
                .join("\n")}`,
            ]
          : []),
        `Deterministic draft: ${JSON.stringify(deterministicDays.map((day) => ({
          dayOfWeek: day.dayOfWeek,
          splitLabel: day.splitLabel,
          focus: day.focus,
          isRestDay: day.isRestDay,
          durationMinutes: day.durationMinutes,
        })))}`,
        "Return shape: { days: [{ dayOfWeek, splitLabel, focus, isRestDay, durationMinutes }] }",
      ].join("\n"),
      schema: llmWeekSchema,
    });

    if (!llmWeek.data) {
      return {
        days: deterministicDays,
        requestExecution: llmWeek.requestExecution,
      };
    }

    return {
      days: sanitizeLlmWeek(llmWeek.data.days, deterministicDays),
      requestExecution: llmWeek.requestExecution,
    };
  }
}
