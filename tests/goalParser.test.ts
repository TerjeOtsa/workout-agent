import { describe, expect, it } from "vitest";
import { parseGoalText } from "@/lib/parsers/goalParser";

describe("goal text parsing heuristics", () => {
  it("extracts frequency range, split, time, and equipment", () => {
    const result = parseGoalText(
      "I wanna train 5-6 days a week, push pull legs, only 45 minutes, home gym with dumbbells.",
    );

    expect(result.frequencyMin).toBe(5);
    expect(result.frequencyMax).toBe(6);
    expect(result.preferredSplit).toBe("PPL");
    expect(result.sessionMinutes).toBe(45);
    expect(result.equipment).toContain("home gym");
    expect(result.equipment).toContain("dumbbells");
  });

  it("captures explicit focus area preferences", () => {
    const result = parseGoalText("Push pull legs, focus on legs and glutes.");
    expect(result.focusAreas).toContain("legs");
    expect(result.focusAreas).toContain("glutes");
  });

  it("supports slash split and times/week phrasing", () => {
    const result = parseGoalText("I can train 4 times per week with push/pull/legs and 1 hour max.");
    expect(result.frequencyMin).toBe(4);
    expect(result.frequencyMax).toBe(4);
    expect(result.preferredSplit).toBe("PPL");
    expect(result.sessionMinutes).toBe(60);
  });

  it("extracts injuries and pain mentions", () => {
    const result = parseGoalText("Need rehab style training with shoulder pain and knee injury.");
    expect(result.primaryGoals).toContain("rehab");
    expect(result.painMentions).toContain("shoulder pain");
    expect(result.injuries).toContain("knee issue");
  });

  it("captures disliked exercises", () => {
    const result = parseGoalText("I hate burpees and avoid deadlift.");
    expect(result.dislikedExercises.some((item) => item.includes("burpees"))).toBe(true);
    expect(result.dislikedExercises.some((item) => item.includes("deadlift"))).toBe(true);
  });

  it("captures liked exercises", () => {
    const result = parseGoalText("I love back squat and prefer pull-up variations.");
    expect(result.likedExercises.some((item) => item.includes("squat"))).toBe(true);
    expect(result.likedExercises.some((item) => item.includes("pull"))).toBe(true);
  });

  it("does not confuse session minute ranges with weekly frequency", () => {
    const result = parseGoalText("I have 45-60 minutes each session, full body split.");
    expect(result.sessionMinutes).toBe(45);
    expect(result.frequencyMin).toBeNull();
    expect(result.frequencyMax).toBeNull();
  });
});
