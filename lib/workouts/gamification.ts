type SetSample = {
  weightKg: number;
  reps: number;
};

type OverloadRewardInput = {
  previousBestSet: SetSample | null;
  currentSet: SetSample;
  isCompound: boolean;
};

type OverloadRewardResult = {
  award: boolean;
  previousVolume: number;
  currentVolume: number;
  volumeGainPct: number;
};

function toVolume(setSample: SetSample) {
  return setSample.weightKg * setSample.reps;
}

export function pickBestSetByVolume(sets: SetSample[]) {
  if (sets.length === 0) {
    return null;
  }

  let best = sets[0];
  let bestVolume = toVolume(best);
  for (let index = 1; index < sets.length; index += 1) {
    const candidate = sets[index];
    const candidateVolume = toVolume(candidate);
    if (candidateVolume > bestVolume) {
      best = candidate;
      bestVolume = candidateVolume;
      continue;
    }
    if (candidateVolume === bestVolume && candidate.weightKg > best.weightKg) {
      best = candidate;
      bestVolume = candidateVolume;
    }
  }
  return best;
}

export function evaluateOverloadReward(input: OverloadRewardInput): OverloadRewardResult {
  const previousVolume = input.previousBestSet ? toVolume(input.previousBestSet) : 0;
  const currentVolume = toVolume(input.currentSet);

  if (!input.previousBestSet || previousVolume <= 0) {
    return {
      award: false,
      previousVolume,
      currentVolume,
      volumeGainPct: 0,
    };
  }

  const volumeGainPct = (currentVolume - previousVolume) / previousVolume;
  if (volumeGainPct <= 0) {
    return {
      award: false,
      previousVolume,
      currentVolume,
      volumeGainPct,
    };
  }

  // Keep rewards aligned with gradual progressive overload, not large spikes.
  if (volumeGainPct > 0.2) {
    return {
      award: false,
      previousVolume,
      currentVolume,
      volumeGainPct,
    };
  }

  const baselineWeight = input.previousBestSet.weightKg;
  const baselineReps = input.previousBestSet.reps;
  const weightDeltaPct = baselineWeight > 0 ? (input.currentSet.weightKg - baselineWeight) / baselineWeight : 0;
  const repsDelta = input.currentSet.reps - baselineReps;

  const minWeightIncrease = input.isCompound ? 0.02 : 0.01;
  const maxWeightIncrease = input.isCompound ? 0.08 : 0.05;

  const weightProgression =
    weightDeltaPct >= minWeightIncrease &&
    weightDeltaPct <= maxWeightIncrease &&
    input.currentSet.reps >= baselineReps - 1;
  const repProgression =
    input.currentSet.weightKg >= baselineWeight &&
    repsDelta >= 1 &&
    repsDelta <= 4;

  return {
    award: weightProgression || repProgression,
    previousVolume,
    currentVolume,
    volumeGainPct,
  };
}

