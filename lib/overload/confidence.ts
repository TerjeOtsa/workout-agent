export type ConfidenceBand = "low" | "medium" | "high";

export type ConfidenceInputs = {
  exerciseName: string;
  setLogsCount: number;
  prescribedSets: number | null;
  rpeCoverage: number;
  adherenceRate: number;
  painSeverity: number;
  daysOld: number;
  hasRepRange: boolean;
};

export type ConfidenceCoachResult = {
  confidenceScore: number;
  confidenceBand: ConfidenceBand;
  clarifyingQuestions: string[];
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function getBand(score: number): ConfidenceBand {
  if (score >= 0.8) {
    return "high";
  }
  if (score >= 0.65) {
    return "medium";
  }
  return "low";
}

export function buildConfidenceCoachResult(input: ConfidenceInputs): ConfidenceCoachResult {
  const targetSets = input.prescribedSets && input.prescribedSets > 0 ? input.prescribedSets : 3;
  const setCoverage = clamp(input.setLogsCount / targetSets, 0, 1);
  const rpeCoverage = clamp(input.rpeCoverage, 0, 1);
  const adherence = clamp(input.adherenceRate, 0, 1);

  const recencyScore =
    input.daysOld <= 4
      ? 1
      : input.daysOld <= 7
        ? 0.9
        : input.daysOld <= 10
          ? 0.75
          : input.daysOld <= 14
            ? 0.6
            : 0.45;

  const rpeScore =
    rpeCoverage >= 0.8
      ? 1
      : rpeCoverage >= 0.5
        ? 0.8
        : rpeCoverage >= 0.2
          ? 0.6
          : 0.45;

  const painScore =
    input.painSeverity >= 7
      ? 0.45
      : input.painSeverity >= 4
        ? 0.65
        : input.painSeverity >= 2
          ? 0.85
          : 1;

  const targetQualityScore = input.hasRepRange ? 1 : 0.6;

  const confidenceScore = round2(
    setCoverage * 0.25 +
      rpeScore * 0.2 +
      adherence * 0.2 +
      recencyScore * 0.15 +
      painScore * 0.1 +
      targetQualityScore * 0.1,
  );

  const confidenceBand = getBand(confidenceScore);
  if (confidenceBand !== "low") {
    return {
      confidenceScore,
      confidenceBand,
      clarifyingQuestions: [],
    };
  }

  const questions: string[] = [];
  if (setCoverage < 0.7) {
    questions.push(`Did you complete all planned working sets for ${input.exerciseName}?`);
  }
  if (rpeCoverage < 0.6) {
    questions.push(`Can you log RPE for each ${input.exerciseName} set next session?`);
  }
  if (adherence < 0.75) {
    questions.push("How many planned sessions did you miss this week, and why?");
  }
  if (input.daysOld > 8) {
    questions.push(`Can you log one fresh top set for ${input.exerciseName} this week?`);
  }
  if (!input.hasRepRange) {
    questions.push(`What rep target do you want to use for ${input.exerciseName} next session?`);
  }
  if (input.painSeverity >= 3) {
    questions.push(`Did ${input.exerciseName} pain change with load, depth, or tempo?`);
  }

  if (questions.length === 0) {
    questions.push(`Any context that would change next-week planning for ${input.exerciseName}?`);
  }

  return {
    confidenceScore,
    confidenceBand,
    clarifyingQuestions: questions.slice(0, 3),
  };
}
