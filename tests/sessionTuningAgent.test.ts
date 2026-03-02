import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Exercise } from "@prisma/client";
import { SessionTuningAgent } from "@/lib/agents/sessionTuningAgent";

const ORIGINAL_ENV = { ...process.env };

function exercise(
  name: string,
  muscleGroup: string,
  movementPattern: string,
  isCompound: boolean,
  equipment = "barbell",
): Exercise {
  return {
    id: `${name}-id`,
    name,
    muscleGroup,
    movementPattern,
    equipment,
    isCompound,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

describe("SessionTuningAgent", () => {
  beforeEach(() => {
    process.env = {
      ...ORIGINAL_ENV,
      AGENT_ORCHESTRATION_ENABLED: "true",
      LLM_ENABLE_REFINEMENT: "false",
      LLM_PROVIDER: "mock",
      ALLOW_EXTERNAL_LLM: "false",
    };
  });

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV };
  });

  const agent = new SessionTuningAgent();
  const available: Exercise[] = [
    exercise("Back Squat", "legs", "squat", true),
    exercise("Romanian Deadlift", "posterior_chain", "hinge", true),
    exercise("Leg Curl", "hamstrings", "knee_flexion", false),
    exercise("Bench Press", "chest", "horizontal_push", true),
    exercise("Lateral Raise", "shoulders", "abduction", false),
    exercise("Chin-Up", "back", "vertical_pull", true, "bodyweight"),
    exercise("Pull-Up", "back", "vertical_pull", true, "bodyweight"),
    exercise("Band-Assisted Chin-Up", "back", "vertical_pull", true, "resistance bands"),
    exercise("Lat Pulldown", "back", "vertical_pull", true, "machine"),
  ];

  it("adds exercises when user asks for more leg work", async () => {
    const result = await agent.execute("user-1", {
      instruction: "add 1 more leg exercise",
      splitLabel: "Legs",
      focus: "leg focus",
      currentExercises: [
        {
          exerciseName: "Back Squat",
          prescribedSets: 4,
          prescribedRepRange: "5-8",
          prescribedRpe: 8,
        },
      ],
      availableExercises: available,
    });

    expect(result.updatedExercises.length).toBeGreaterThan(1);
    expect(result.summary.toLowerCase()).toContain("added");
  });

  it("reduces volume when user requests easier session", async () => {
    const beforeSets = 7;
    const result = await agent.execute("user-1", {
      instruction: "less shoulder volume and easier session",
      splitLabel: "Push",
      focus: "upper push",
      currentExercises: [
        {
          exerciseName: "Bench Press",
          prescribedSets: 4,
          prescribedRepRange: "6-8",
          prescribedRpe: 8,
        },
        {
          exerciseName: "Lateral Raise",
          prescribedSets: 3,
          prescribedRepRange: "12-15",
          prescribedRpe: 8.5,
        },
      ],
      availableExercises: available,
    });

    const afterSets = result.updatedExercises.reduce((sum, item) => sum + item.prescribedSets, 0);
    expect(afterSets).toBeLessThan(beforeSets);
  });

  it("substitutes a too-hard exercise with an easier progression path", async () => {
    const result = await agent.execute("user-1", {
      instruction: "chin up is too hard, please make it easier",
      splitLabel: "Pull",
      focus: "back",
      currentExercises: [
        {
          exerciseName: "Chin-Up",
          prescribedSets: 3,
          prescribedRepRange: "6-8",
          prescribedRpe: 8,
        },
      ],
      availableExercises: available,
    });

    const exerciseNames = result.updatedExercises.map((item) => item.exerciseName);
    expect(exerciseNames).not.toContain("Chin-Up");
    expect(exerciseNames.some((name) => name === "Band-Assisted Chin-Up" || name === "Lat Pulldown")).toBe(true);
    expect(result.summary.toLowerCase()).toContain("swapped");
  });

  it("substitutes a too-easy exercise with a harder progression path", async () => {
    const result = await agent.execute("user-1", {
      instruction: "lat pulldown feels too easy now, make it harder",
      splitLabel: "Pull",
      focus: "back",
      currentExercises: [
        {
          exerciseName: "Lat Pulldown",
          prescribedSets: 3,
          prescribedRepRange: "8-12",
          prescribedRpe: 7,
        },
      ],
      availableExercises: available,
    });

    const exerciseNames = result.updatedExercises.map((item) => item.exerciseName);
    expect(exerciseNames).not.toContain("Lat Pulldown");
    expect(exerciseNames.some((name) => name === "Chin-Up" || name === "Pull-Up")).toBe(true);
  });
});
