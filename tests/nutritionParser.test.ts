import { describe, expect, it } from "vitest";
import { buildPantryMealIdeas, generateMealVariants, parseMealLog } from "@/lib/nutrition/parser";

describe("nutrition pantry meal helper", () => {
  it("returns varied pantry-driven recipe ideas instead of a fixed weekly plan", () => {
    const ideas = buildPantryMealIdeas(
      [
        { name: "eggs" },
        { name: "chicken breast" },
        { name: "rice" },
        { name: "pasta" },
        { name: "spinach" },
        { name: "greek yogurt" },
        { name: "tortillas" },
      ],
      "MAINTAIN",
    );

    expect(ideas.suggestions.length).toBeGreaterThan(3);
    expect(new Set(ideas.suggestions.map((idea) => idea.title)).size).toBe(ideas.suggestions.length);
    expect(ideas.suggestions.every((idea) => idea.ingredients.length >= 3)).toBe(true);
    expect(ideas.suggestions.every((idea) => idea.pantryCoverage >= 0)).toBe(true);
  });

  it("biases ideas based on the helper query", () => {
    const ideas = buildPantryMealIdeas(
      [
        { name: "eggs" },
        { name: "rice" },
        { name: "spinach" },
        { name: "greek yogurt" },
        { name: "banana" },
        { name: "protein powder" },
      ],
      "MAINTAIN",
      "fast breakfast",
    );

    expect(ideas.note.toLowerCase()).toContain("fast breakfast");
    expect(ideas.suggestions[0]?.mealType).toBe("breakfast");
  });

  it("parses grams and cup/tbsp units with reasonable macros", () => {
    const parsed = parseMealLog("200g chicken, 1 cup rice, 1 tbsp olive oil");
    expect(parsed.confidence).toBeGreaterThan(0.9);
    expect(parsed.totals.calories).toBeGreaterThan(500);
    expect(parsed.totals.protein).toBeGreaterThan(55);
  });

  it("handles common mixed natural language food entries", () => {
    const parsed = parseMealLog("2 eggs and toast, greek yogurt, banana");
    expect(parsed.confidence).toBeGreaterThan(0.7);
    expect(parsed.totals.calories).toBeGreaterThan(250);
  });

  it("creates pantry-aware meal optimization variants", () => {
    const ideas = buildPantryMealIdeas(
      [{ name: "eggs" }, { name: "rice" }, { name: "frozen vegetables" }, { name: "greek yogurt" }],
      "MAINTAIN",
      "cheap lunch",
    );
    const recipe = ideas.suggestions[0];
    expect(recipe).toBeTruthy();
    if (!recipe) {
      return;
    }
    const variants = generateMealVariants(recipe, [
      { name: "eggs" },
      { name: "rice" },
      { name: "frozen vegetables" },
      { name: "greek yogurt" },
    ]);

    expect(variants.length).toBe(3);
    expect(variants.some((variant) => variant.id === "cheaper")).toBe(true);
    expect(variants.some((variant) => variant.id === "higher_protein")).toBe(true);
    expect(variants.some((variant) => variant.id === "faster_prep")).toBe(true);
    expect(variants.every((variant) => variant.pantryCoverage >= 0)).toBe(true);
  });
});
