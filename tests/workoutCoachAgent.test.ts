import { describe, expect, it } from "vitest";
import type { Exercise } from "@prisma/client";
import { COMMON_EXERCISES } from "@/lib/data/exercises";
import { parseGoalText } from "@/lib/parsers/goalParser";
import { buildLlmExercisePool, buildWorkoutDayPlansDeterministic } from "@/lib/agents/workoutCoachAgent";

function toExerciseLibrary(seed = COMMON_EXERCISES): Exercise[] {
  const now = new Date("2026-02-22T00:00:00.000Z");
  return seed.map((exercise, index) => ({
    id: `exercise-${index}`,
    name: exercise.name,
    muscleGroup: exercise.muscleGroup,
    movementPattern: exercise.movementPattern,
    equipment: exercise.equipment,
    isCompound: exercise.isCompound,
    createdAt: now,
    updatedAt: now,
  }));
}

describe("workout coach deterministic planning", () => {
  const library = toExerciseLibrary();

  it("builds strength-biased sessions with compound-first ordering", () => {
    const goalProfile = parseGoalText("I want to get stronger, train push pull legs 5 days, 45 minutes.");
    goalProfile.primaryGoals = ["strength"];

    const result = buildWorkoutDayPlansDeterministic({
      goalProfile,
      scheduledDays: [
        {
          dayOfWeek: 1,
          date: new Date("2026-02-23T00:00:00.000Z"),
          splitLabel: "Push",
          focus: "Push strength",
          isRestDay: false,
          durationMinutes: 45,
        },
      ],
      availableExercises: library,
      ragSnippets: [],
    });

    const day = result[0];
    expect(day).toBeTruthy();
    if (!day) {
      return;
    }

    const first = day.exercises[0];
    const firstExercise = library.find((exercise) => exercise.name === first.exerciseName);
    expect(firstExercise?.isCompound).toBe(true);
    expect(first.prescribedRpe).toBeGreaterThanOrEqual(7);
    expect(first.prescribedRpe).toBeLessThanOrEqual(8.5);
    expect(first.prescribedRepRange).toMatch(/^\d+-\d+$/);
  });

  it("caps intensity for rehab or pain-aware contexts", () => {
    const goalProfile = parseGoalText("Need rehab training with shoulder pain and knee pain, 45 minutes.");
    goalProfile.primaryGoals = ["rehab"];

    const result = buildWorkoutDayPlansDeterministic({
      goalProfile,
      scheduledDays: [
        {
          dayOfWeek: 2,
          date: new Date("2026-02-24T00:00:00.000Z"),
          splitLabel: "Upper",
          focus: "Rehab upper",
          isRestDay: false,
          durationMinutes: 45,
        },
      ],
      availableExercises: library,
      ragSnippets: [],
    });

    const day = result[0];
    expect(day).toBeTruthy();
    if (!day) {
      return;
    }

    expect(day.exercises.every((exercise) => exercise.prescribedRpe <= 7.5)).toBe(true);
    expect(
      day.exercises.every((exercise) => {
        const [min] = exercise.prescribedRepRange.split("-");
        return Number(min) >= 6;
      }),
    ).toBe(true);
  });

  it("respects disliked exercises and favors liked options", () => {
    const goalProfile = parseGoalText("I like pull-up and hate lat pulldown. 50 minutes pull day.");
    goalProfile.likedExercises = ["pull-up"];
    goalProfile.dislikedExercises = ["lat pulldown"];

    const result = buildWorkoutDayPlansDeterministic({
      goalProfile,
      scheduledDays: [
        {
          dayOfWeek: 3,
          date: new Date("2026-02-25T00:00:00.000Z"),
          splitLabel: "Pull",
          focus: "Pull",
          isRestDay: false,
          durationMinutes: 50,
        },
      ],
      availableExercises: library,
      ragSnippets: [],
    });

    const day = result[0];
    expect(day).toBeTruthy();
    if (!day) {
      return;
    }

    const names = day.exercises.map((exercise) => exercise.exerciseName.toLowerCase());
    expect(names.some((name) => name.includes("pull-up"))).toBe(true);
    expect(names.some((name) => name.includes("lat pulldown"))).toBe(false);
  });

  it("fits short sessions to realistic total set budget", () => {
    const goalProfile = parseGoalText("full body 30 minutes");

    const result = buildWorkoutDayPlansDeterministic({
      goalProfile,
      scheduledDays: [
        {
          dayOfWeek: 4,
          date: new Date("2026-02-26T00:00:00.000Z"),
          splitLabel: "Full Body",
          focus: "Full body",
          isRestDay: false,
          durationMinutes: 30,
        },
      ],
      availableExercises: library,
      ragSnippets: [],
    });

    const day = result[0];
    expect(day).toBeTruthy();
    if (!day) {
      return;
    }

    const totalSets = day.exercises.reduce((sum, exercise) => sum + exercise.prescribedSets, 0);
    expect(day.exercises.length).toBeLessThanOrEqual(4);
    expect(totalSets).toBeLessThanOrEqual(10);
  });

  it("builds a focused llm exercise pool instead of sending the full library", () => {
    const goalProfile = parseGoalText(
      "I can train 4 days a week for 45 minutes. Home gym. I want bigger legs and less shoulder irritation.",
    );
    const scheduledDays = [
      {
        dayOfWeek: 1,
        date: new Date("2026-02-23T00:00:00.000Z"),
        splitLabel: "Lower",
        focus: "Leg emphasis",
        isRestDay: false,
        durationMinutes: 45,
      },
      {
        dayOfWeek: 2,
        date: new Date("2026-02-24T00:00:00.000Z"),
        splitLabel: "Upper",
        focus: "Shoulder-safe upper",
        isRestDay: false,
        durationMinutes: 45,
      },
      {
        dayOfWeek: 4,
        date: new Date("2026-02-26T00:00:00.000Z"),
        splitLabel: "Lower",
        focus: "Posterior chain",
        isRestDay: false,
        durationMinutes: 45,
      },
      {
        dayOfWeek: 6,
        date: new Date("2026-02-28T00:00:00.000Z"),
        splitLabel: "Full Body",
        focus: "Compound work",
        isRestDay: false,
        durationMinutes: 45,
      },
    ];

    const deterministicDayPlans = buildWorkoutDayPlansDeterministic({
      goalProfile,
      scheduledDays,
      availableExercises: library,
      ragSnippets: [],
    });

    const pool = buildLlmExercisePool({
      goalProfile,
      scheduledDays,
      candidateExercises: library,
      deterministicDayPlans,
    });

    const deterministicNames = new Set(
      deterministicDayPlans.flatMap((day) => day.exercises.map((exercise) => exercise.exerciseName)),
    );

    expect(pool.length).toBeLessThan(library.length);
    expect(pool.length).toBeLessThanOrEqual(28);
    expect(Array.from(deterministicNames).every((name) => pool.some((exercise) => exercise.name === name))).toBe(true);
  });
});
