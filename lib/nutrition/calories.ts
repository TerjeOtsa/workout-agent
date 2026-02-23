import type { ActivityLevel, UserGoal } from "@prisma/client";

const ACTIVITY_MULTIPLIERS: Record<ActivityLevel, number> = {
  SEDENTARY: 1.2,
  LIGHT: 1.375,
  MODERATE: 1.55,
  ACTIVE: 1.725,
  VERY_ACTIVE: 1.9,
};

type CalorieInput = {
  sex?: string | null;
  age?: number | null;
  heightCm?: number | null;
  weightKg?: number | null;
  activityLevel: ActivityLevel;
  goal: UserGoal;
  targetRateKgPerWeek?: number | null;
  overrideCalories?: number | null;
};

function mifflinStJeor({
  sex,
  age,
  heightCm,
  weightKg,
}: {
  sex?: string | null;
  age?: number | null;
  heightCm?: number | null;
  weightKg?: number | null;
}) {
  if (!age || !heightCm || !weightKg) {
    return null;
  }

  const maleEstimate = 10 * weightKg + 6.25 * heightCm - 5 * age + 5;
  const femaleEstimate = 10 * weightKg + 6.25 * heightCm - 5 * age - 161;

  if (!sex) {
    return (maleEstimate + femaleEstimate) / 2;
  }

  const normalized = sex.toLowerCase();
  if (normalized.startsWith("m")) {
    return maleEstimate;
  }
  if (normalized.startsWith("f")) {
    return femaleEstimate;
  }
  return (maleEstimate + femaleEstimate) / 2;
}

export function calculateCalorieTarget(input: CalorieInput) {
  if (input.overrideCalories && input.overrideCalories > 0) {
    return input.overrideCalories;
  }

  const bmr = mifflinStJeor(input);
  if (!bmr) {
    return 2200;
  }

  const maintenance = bmr * ACTIVITY_MULTIPLIERS[input.activityLevel];
  const desiredRate = Math.abs(input.targetRateKgPerWeek ?? 0.25);
  const adjustment = Math.round((7700 * desiredRate) / 7);

  if (input.goal === "CUT") {
    return Math.round(maintenance - Math.max(250, Math.min(600, adjustment)));
  }
  if (input.goal === "BULK") {
    return Math.round(maintenance + Math.max(200, Math.min(500, adjustment)));
  }

  return Math.round(maintenance);
}
