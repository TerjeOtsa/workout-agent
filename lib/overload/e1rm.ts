export type E1rmInput = {
  weightKg: number;
  reps: number;
};

export function estimateE1RM(weightKg: number, reps: number) {
  if (weightKg <= 0 || reps <= 0) {
    return 0;
  }
  return weightKg * (1 + reps / 30);
}

export function estimateTopSetE1RM(sets: E1rmInput[]) {
  if (sets.length === 0) {
    return 0;
  }
  const bestSet = sets.reduce((best, current) => {
    const currentE1rm = estimateE1RM(current.weightKg, current.reps);
    const bestE1rm = estimateE1RM(best.weightKg, best.reps);
    return currentE1rm > bestE1rm ? current : best;
  });
  return estimateE1RM(bestSet.weightKg, bestSet.reps);
}

export type MuscleVolumeEntry = {
  muscleGroup: string;
  weightKg: number;
  reps: number;
};

export function computeWeeklyVolume(entries: MuscleVolumeEntry[]) {
  const volumeByMuscle = new Map<string, number>();

  for (const entry of entries) {
    const current = volumeByMuscle.get(entry.muscleGroup) ?? 0;
    volumeByMuscle.set(entry.muscleGroup, current + entry.weightKg * entry.reps);
  }

  return Object.fromEntries(volumeByMuscle.entries());
}
