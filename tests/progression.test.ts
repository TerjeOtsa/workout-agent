import { describe, expect, it } from "vitest";
import { decideProgression } from "@/lib/overload/progression";

describe("progression decision rules", () => {
  it("increases load when all reps are hit at acceptable RPE", () => {
    const result = decideProgression({
      exerciseName: "Back Squat",
      isCompound: true,
      currentLoadKg: 100,
      currentSets: 4,
      painSeverity: 0,
      weekNumber: 2,
      weeksSinceDeload: 2,
      adherenceRate: 1,
      setPerformances: [
        { targetReps: 5, actualReps: 5, rpe: 8 },
        { targetReps: 5, actualReps: 5, rpe: 7.5 },
      ],
    });

    expect(result.action).toBe("increase");
    expect(result.nextLoadKg).toBeGreaterThan(100);
  });

  it("deloads on fatigue markers", () => {
    const result = decideProgression({
      exerciseName: "Bench Press",
      isCompound: true,
      currentLoadKg: 90,
      currentSets: 4,
      painSeverity: 2,
      weekNumber: 5,
      weeksSinceDeload: 7,
      adherenceRate: 0.65,
      setPerformances: [
        { targetReps: 6, actualReps: 4, rpe: 9.5 },
        { targetReps: 6, actualReps: 4, rpe: 9.5 },
      ],
    });

    expect(result.action).toBe("deload");
    expect(result.nextSets).toBeLessThan(4);
    expect(result.nextLoadKg).toBeLessThan(90);
  });

  it("reduces load and flags substitutions when pain is high", () => {
    const result = decideProgression({
      exerciseName: "Deadlift",
      isCompound: true,
      currentLoadKg: 140,
      currentSets: 3,
      painSeverity: 8,
      weekNumber: 3,
      weeksSinceDeload: 2,
      adherenceRate: 0.9,
      setPerformances: [{ targetReps: 5, actualReps: 5, rpe: 8 }],
    });

    expect(result.action).toBe("decrease");
    expect(result.needsSubstitution).toBe(true);
    expect(result.nextLoadKg).toBeLessThan(140);
  });
});
