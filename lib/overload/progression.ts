export type SetPerformance = {
  targetReps: number;
  actualReps: number;
  rpe: number | null;
};

export type ProgressionInput = {
  exerciseName: string;
  isCompound: boolean;
  currentLoadKg: number;
  currentSets: number;
  painSeverity: number;
  weekNumber: number;
  weeksSinceDeload: number;
  adherenceRate: number;
  setPerformances: SetPerformance[];
};

export type ProgressionDecision = {
  action: "increase" | "hold" | "decrease" | "deload";
  loadDeltaPercent: number;
  nextLoadKg: number;
  nextSets: number;
  reason: string;
  needsSubstitution: boolean;
};

function roundToNearestHalf(value: number) {
  return Math.round(value * 2) / 2;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function summarizePerformance(setPerformances: SetPerformance[]) {
  if (setPerformances.length === 0) {
    return {
      hitAllReps: false,
      missedAnyReps: true,
      avgRpe: 10,
      missedRepRate: 1,
    };
  }

  let totalTargetReps = 0;
  let totalActualReps = 0;
  let rpeTotal = 0;
  let rpeCount = 0;

  for (const set of setPerformances) {
    totalTargetReps += set.targetReps;
    totalActualReps += set.actualReps;
    if (set.rpe !== null) {
      rpeTotal += set.rpe;
      rpeCount += 1;
    }
  }

  const hitAllReps = totalActualReps >= totalTargetReps;
  const missedRepRate =
    totalTargetReps === 0 ? 0 : clamp((totalTargetReps - totalActualReps) / totalTargetReps, 0, 1);
  const avgRpe = rpeCount === 0 ? 8 : rpeTotal / rpeCount;

  return {
    hitAllReps,
    missedAnyReps: totalActualReps < totalTargetReps,
    avgRpe,
    missedRepRate,
  };
}

function shouldDeload(
  weekNumber: number,
  weeksSinceDeload: number,
  adherenceRate: number,
  missedRepRate: number,
  avgRpe: number,
) {
  const scheduledDeload = weeksSinceDeload >= 6 || weekNumber % 6 === 0;
  const fatigueTriggered = adherenceRate < 0.7 || missedRepRate >= 0.25 || avgRpe > 9.2;
  return scheduledDeload || fatigueTriggered;
}

export function decideProgression(input: ProgressionInput): ProgressionDecision {
  const { hitAllReps, missedAnyReps, avgRpe, missedRepRate } = summarizePerformance(input.setPerformances);

  if (input.painSeverity >= 7) {
    const reducedLoad = roundToNearestHalf(input.currentLoadKg * 0.92);
    return {
      action: "decrease",
      loadDeltaPercent: -8,
      nextLoadKg: reducedLoad,
      nextSets: Math.max(1, Math.floor(input.currentSets * 0.7)),
      needsSubstitution: true,
      reason:
        "Pain above threshold. Reduce load/volume and use a safer movement variation. Seek clinician input if symptoms persist.",
    };
  }

  if (shouldDeload(input.weekNumber, input.weeksSinceDeload, input.adherenceRate, missedRepRate, avgRpe)) {
    return {
      action: "deload",
      loadDeltaPercent: -10,
      nextLoadKg: roundToNearestHalf(input.currentLoadKg * 0.9),
      nextSets: Math.max(1, Math.floor(input.currentSets * 0.65)),
      needsSubstitution: input.painSeverity >= 4,
      reason: "Deload week triggered by schedule or fatigue markers.",
    };
  }

  if (hitAllReps && avgRpe <= 8) {
    const increasePercent = input.isCompound ? 4 : 2;
    return {
      action: "increase",
      loadDeltaPercent: increasePercent,
      nextLoadKg: roundToNearestHalf(input.currentLoadKg * (1 + increasePercent / 100)),
      nextSets: input.currentSets,
      needsSubstitution: false,
      reason: "All reps completed at acceptable effort. Increase load next week.",
    };
  }

  if (missedAnyReps || avgRpe > 9) {
    const reducePercent = avgRpe > 9.5 ? 5 : 2.5;
    return {
      action: reducePercent > 0 ? "decrease" : "hold",
      loadDeltaPercent: -reducePercent,
      nextLoadKg: roundToNearestHalf(input.currentLoadKg * (1 - reducePercent / 100)),
      nextSets: input.currentSets,
      needsSubstitution: input.painSeverity >= 5,
      reason: "Performance or effort suggests fatigue. Keep load conservative.",
    };
  }

  return {
    action: "hold",
    loadDeltaPercent: 0,
    nextLoadKg: roundToNearestHalf(input.currentLoadKg),
    nextSets: input.currentSets,
    needsSubstitution: false,
    reason: "Maintain current load and accumulate stable quality reps.",
  };
}
