import { describe, expect, it } from "vitest";
import { evaluateOverloadReward, pickBestSetByVolume } from "@/lib/workouts/gamification";

describe("workout gamification", () => {
  it("awards reward for compound lift when load progresses in a safe range", () => {
    const result = evaluateOverloadReward({
      previousBestSet: { weightKg: 100, reps: 5 },
      currentSet: { weightKg: 102.5, reps: 5 },
      isCompound: true,
    });

    expect(result.award).toBe(true);
    expect(result.volumeGainPct).toBeGreaterThan(0);
  });

  it("awards reward for rep progression at same load", () => {
    const result = evaluateOverloadReward({
      previousBestSet: { weightKg: 50, reps: 10 },
      currentSet: { weightKg: 50, reps: 11 },
      isCompound: false,
    });

    expect(result.award).toBe(true);
  });

  it("does not award reward for overly large jumps", () => {
    const result = evaluateOverloadReward({
      previousBestSet: { weightKg: 100, reps: 5 },
      currentSet: { weightKg: 130, reps: 8 },
      isCompound: true,
    });

    expect(result.award).toBe(false);
  });

  it("does not award reward when volume does not improve", () => {
    const result = evaluateOverloadReward({
      previousBestSet: { weightKg: 80, reps: 8 },
      currentSet: { weightKg: 80, reps: 7 },
      isCompound: false,
    });

    expect(result.award).toBe(false);
  });

  it("picks highest volume set and breaks ties by heavier load", () => {
    const best = pickBestSetByVolume([
      { weightKg: 60, reps: 10 },
      { weightKg: 75, reps: 8 },
      { weightKg: 50, reps: 12 },
    ]);

    expect(best).toEqual({ weightKg: 75, reps: 8 });
  });
});
