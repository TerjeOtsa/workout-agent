import { describe, expect, it } from "vitest";
import { computeNextWorkoutStreak } from "@/lib/workouts/sessionService";

describe("workout streak computation", () => {
  it("starts at 1 when no prior streak exists", () => {
    const result = computeNextWorkoutStreak(
      {
        currentStreak: 0,
        bestStreak: 0,
        lastDate: null,
      },
      new Date("2026-02-22T12:00:00.000Z"),
    );

    expect(result.currentStreak).toBe(1);
    expect(result.bestStreak).toBe(1);
  });

  it("increments on consecutive days", () => {
    const result = computeNextWorkoutStreak(
      {
        currentStreak: 3,
        bestStreak: 3,
        lastDate: new Date("2026-02-21T08:00:00.000Z"),
      },
      new Date("2026-02-22T12:00:00.000Z"),
    );

    expect(result.currentStreak).toBe(4);
    expect(result.bestStreak).toBe(4);
  });

  it("does not increment twice on same day", () => {
    const result = computeNextWorkoutStreak(
      {
        currentStreak: 4,
        bestStreak: 5,
        lastDate: new Date("2026-02-22T06:00:00.000Z"),
      },
      new Date("2026-02-22T21:00:00.000Z"),
    );

    expect(result.currentStreak).toBe(4);
    expect(result.bestStreak).toBe(5);
  });

  it("resets when a day gap is missed", () => {
    const result = computeNextWorkoutStreak(
      {
        currentStreak: 6,
        bestStreak: 8,
        lastDate: new Date("2026-02-19T10:00:00.000Z"),
      },
      new Date("2026-02-22T10:00:00.000Z"),
    );

    expect(result.currentStreak).toBe(1);
    expect(result.bestStreak).toBe(8);
  });
});

