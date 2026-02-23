import { describe, expect, it } from "vitest";
import { startOfDay } from "date-fns";
import { buildWeekSchedule } from "@/lib/agents/schedulerAgent";
import { parseGoalText } from "@/lib/parsers/goalParser";

describe("scheduler agent week generation", () => {
  it("uses parsed goal constraints to produce a high-frequency leg-emphasis week", () => {
    const goalProfile = parseGoalText(
      "I want 5-6 days per week, push pull legs, only 45 min sessions, home gym, focus on legs.",
    );
    const week = buildWeekSchedule({
      goalProfile,
      weekStartDate: startOfDay(new Date("2026-02-21T00:00:00.000Z")),
    });

    const trainingDays = week.filter((day) => !day.isRestDay);
    const legDays = trainingDays.filter((day) => day.splitLabel === "Legs" || day.splitLabel === "Lower");

    expect(trainingDays.length).toBe(6);
    expect(legDays.length).toBeGreaterThanOrEqual(2);
    expect(trainingDays.every((day) => day.durationMinutes === 45)).toBe(true);
  });
});
