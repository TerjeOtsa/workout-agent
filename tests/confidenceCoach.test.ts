import { describe, expect, it } from "vitest";
import { buildConfidenceCoachResult } from "@/lib/overload/confidence";

describe("confidence coach", () => {
  it("returns high confidence for complete recent data", () => {
    const result = buildConfidenceCoachResult({
      exerciseName: "Back Squat",
      setLogsCount: 4,
      prescribedSets: 4,
      rpeCoverage: 1,
      adherenceRate: 0.95,
      painSeverity: 1,
      daysOld: 1,
      hasRepRange: true,
    });

    expect(result.confidenceBand).toBe("high");
    expect(result.confidenceScore).toBeGreaterThan(0.8);
    expect(result.clarifyingQuestions.length).toBe(0);
  });

  it("returns low confidence with targeted questions when data quality is poor", () => {
    const result = buildConfidenceCoachResult({
      exerciseName: "Bench Press",
      setLogsCount: 1,
      prescribedSets: 4,
      rpeCoverage: 0,
      adherenceRate: 0.5,
      painSeverity: 5,
      daysOld: 12,
      hasRepRange: false,
    });

    expect(result.confidenceBand).toBe("low");
    expect(result.confidenceScore).toBeLessThan(0.65);
    expect(result.clarifyingQuestions.length).toBeGreaterThan(0);
  });
});
