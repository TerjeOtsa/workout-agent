import { describe, expect, it } from "vitest";
import { buildPantryMealPlan, generateMealVariants, parseMealLog } from "@/lib/nutrition/parser";

describe("nutrition pantry meal plan", () => {
  it("returns clickable recipe keys and structured recipes", () => {
    const plan = buildPantryMealPlan(
      [{ name: "eggs" }, { name: "chicken breast" }, { name: "rice" }, { name: "spinach" }],
      "MAINTAIN",
    );

    expect(plan.weeklyPlan.length).toBe(7);
    expect(plan.weeklyPlan[0]?.meals.breakfast.recipeKey).toBeTruthy();
    expect(plan.weeklyPlan[0]?.meals.lunch.recipeKey).toBeTruthy();
    expect(plan.recipes.length).toBeGreaterThan(0);
    expect(plan.recipes[0]?.ingredients.length).toBeGreaterThan(0);
    expect(plan.recipes[0]?.method.length).toBeGreaterThan(0);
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
    const plan = buildPantryMealPlan(
      [{ name: "eggs" }, { name: "rice" }, { name: "frozen vegetables" }, { name: "greek yogurt" }],
      "MAINTAIN",
    );
    const recipe = plan.recipes[0];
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
