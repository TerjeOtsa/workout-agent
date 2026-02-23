import { describe, expect, it } from "vitest";
import { COMMON_EXERCISES } from "@/lib/data/exercises";

describe("exercise library", () => {
  it("is substantially expanded and has unique names", () => {
    const names = COMMON_EXERCISES.map((exercise) => exercise.name.toLowerCase());
    const unique = new Set(names);

    expect(COMMON_EXERCISES.length).toBeGreaterThanOrEqual(65);
    expect(unique.size).toBe(COMMON_EXERCISES.length);
  });
});
