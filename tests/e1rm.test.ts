import { describe, expect, it } from "vitest";
import { estimateE1RM, estimateTopSetE1RM } from "@/lib/overload/e1rm";

describe("e1RM calculations", () => {
  it("computes Epley estimate for a single top set", () => {
    const e1rm = estimateE1RM(100, 5);
    expect(e1rm).toBeCloseTo(116.67, 1);
  });

  it("returns 0 for invalid values", () => {
    expect(estimateE1RM(0, 5)).toBe(0);
    expect(estimateE1RM(100, 0)).toBe(0);
  });

  it("picks highest estimated top set", () => {
    const e1rm = estimateTopSetE1RM([
      { weightKg: 100, reps: 5 },
      { weightKg: 95, reps: 8 },
      { weightKg: 110, reps: 2 },
    ]);
    expect(e1rm).toBeCloseTo(120.33, 1);
  });
});
