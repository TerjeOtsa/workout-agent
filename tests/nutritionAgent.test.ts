import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { generateStructuredOutputMock, shouldUseLlmRefinementMock } = vi.hoisted(() => ({
  generateStructuredOutputMock: vi.fn(),
  shouldUseLlmRefinementMock: vi.fn(),
}));

vi.mock("@/lib/llm/structured", () => ({
  generateStructuredOutput: generateStructuredOutputMock,
}));

vi.mock("@/lib/agents/runtime", () => ({
  shouldUseLlmRefinement: shouldUseLlmRefinementMock,
}));

import { NutritionAgent, runNutritionDeterministic } from "@/lib/agents/nutritionAgent";

const ORIGINAL_ENV = { ...process.env };

function makeUser() {
  return {
    id: "user_1",
    email: "demo@example.com",
    passwordHash: "hash",
    role: "USER",
    canManageUsers: false,
    sex: "MALE",
    age: 30,
    heightCm: 180,
    weightKg: 82,
    activityLevel: "MODERATE",
    nutritionGoal: "MAINTAIN",
    targetRateKgPerWeek: 0,
    calorieTargetOverride: null,
    workoutStreakCount: 0,
    workoutStreakBest: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
  } as const;
}

beforeEach(() => {
  process.env = { ...ORIGINAL_ENV, LLM_PROVIDER: "nvidia" };
  generateStructuredOutputMock.mockReset();
  shouldUseLlmRefinementMock.mockReset();
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("NutritionAgent", () => {
  it("keeps deterministic meal logging metadata when AI is unavailable", () => {
    const result = runNutritionDeterministic({
      user: makeUser() as never,
      rawText: "2 eggs and oatmeal",
    });

    expect(result.mealLog?.estimationMode).toBe("deterministic");
    expect(result.mealLog?.providerLabel).toBe("Local rules");
    expect(result.mealLog?.calories).toBeGreaterThan(0);
  });

  it("uses AI to refine meal log calories and protein when available", async () => {
    shouldUseLlmRefinementMock.mockReturnValue(true);
    generateStructuredOutputMock.mockResolvedValue({
      note: "Adjusted the portion sizes to typical servings.",
      assumptions: ["used 2 large eggs", "used 1 cooked cup of oatmeal"],
      items: [
        {
          label: "eggs",
          quantityText: "2 large",
          calories: 156,
          proteinG: 12.6,
          carbsG: 1.2,
          fatG: 10.6,
        },
        {
          label: "oatmeal",
          quantityText: "1 cooked cup",
          calories: 154,
          proteinG: 5.4,
          carbsG: 27,
          fatG: 2.5,
        },
      ],
      confidence: 0.86,
    });

    const agent = new NutritionAgent();
    const result = await agent.execute("user_1", {
      user: makeUser() as never,
      rawText: "2 eggs and oatmeal",
    });

    expect(generateStructuredOutputMock).toHaveBeenCalledTimes(1);
    expect(result.mealLog?.estimationMode).toBe("ai");
    expect(result.mealLog?.providerLabel).toBe("NVIDIA");
    expect(result.mealLog?.calories).toBe(310);
    expect(result.mealLog?.proteinG).toBe(18);
    expect(result.mealLog?.estimationNote).toContain("portion sizes");
    expect(result.mealLog?.assumptions).toEqual(["used 2 large eggs", "used 1 cooked cup of oatmeal"]);
  });

  it("keeps whole-item AI corrections when the deterministic parser undercounts pizza", async () => {
    shouldUseLlmRefinementMock.mockReturnValue(true);
    generateStructuredOutputMock.mockResolvedValue({
      note: "Adjusted to a whole packaged item instead of a single serving.",
      assumptions: ["used one full frozen pizza"],
      items: [
        {
          label: "Big One pepperoni frozen pizza",
          quantityText: "1 whole pizza",
          calories: 980,
          proteinG: 42,
          carbsG: 108,
          fatG: 46,
        },
      ],
      confidence: 0.84,
    });

    const agent = new NutritionAgent();
    const result = await agent.execute("user_1", {
      user: makeUser() as never,
      rawText: "1 big one pepperoni frozen pizza",
    });

    expect(generateStructuredOutputMock).toHaveBeenCalledTimes(1);
    const prompt = generateStructuredOutputMock.mock.calls[0]?.[0]?.userPrompt ?? "";
    expect(prompt).toContain("whole item or package");
    expect(prompt).toContain("If the raw text says 1 pizza or 1 frozen pizza");
    expect(prompt).toContain("Never describe a whole item while returning single-serving calories.");
    expect(result.mealLog?.estimationMode).toBe("ai");
    expect(result.mealLog?.providerLabel).toBe("NVIDIA");
    expect(result.mealLog?.calories).toBe(980);
  });

  it("still falls back on large unexplained AI drifts", async () => {
    shouldUseLlmRefinementMock.mockReturnValue(true);
    generateStructuredOutputMock.mockResolvedValue({
      note: "Made a much larger estimate.",
      assumptions: ["used very large portions"],
      items: [
        {
          label: "eggs and oatmeal",
          quantityText: "extra large bowl",
          calories: 900,
          proteinG: 40,
          carbsG: 80,
          fatG: 35,
        },
      ],
      confidence: 0.7,
    });

    const agent = new NutritionAgent();
    const result = await agent.execute("user_1", {
      user: makeUser() as never,
      rawText: "2 eggs and oatmeal",
    });

    expect(result.mealLog?.estimationMode).toBe("deterministic");
    expect(result.mealLog?.providerLabel).toBe("Local rules");
  });

  it("uses AI to refine pantry meal ideas when available", async () => {
    shouldUseLlmRefinementMock.mockReturnValue(true);
    generateStructuredOutputMock.mockResolvedValue({
      note: "Built one pantry-first recipe that best fits the request.",
      recipe: {
        title: "Egg Fried Rice Bowl",
        summary: "Quick fried rice with eggs and frozen vegetables.",
        ingredients: ["2 eggs", "1 cup cooked rice", "1 cup frozen vegetables", "1 tbsp soy sauce"],
        method: [
          "Heat a large pan over medium heat and add the frozen vegetables. Cook for 3 minutes until hot.",
          "Push the vegetables to one side, crack in the eggs, and stir for 1 to 2 minutes until just set.",
          "Add the cooked rice and soy sauce, then stir for 2 minutes until the rice is hot and evenly coated.",
          "Taste once, then serve the bowl while it is still hot.",
        ],
        tips: ["Use day-old rice if you have it."],
        tags: ["fast", "high_protein", "dinner"],
        estimatedMinutes: 15,
        mealType: "dinner",
      },
    });

    const agent = new NutritionAgent();
    const result = await agent.execute("user_1", {
      user: makeUser() as never,
      pantryItems: [{ name: "eggs" }, { name: "rice" }, { name: "frozen vegetables" }, { name: "greek yogurt" }, { name: "banana" }, { name: "tortilla" }] as never,
      mealIdeaQuery: "fast high protein meals",
      generateMealIdeas: true,
    });

    expect(generateStructuredOutputMock).toHaveBeenCalledTimes(1);
    expect(generateStructuredOutputMock.mock.calls[0]?.[0]?.promptFileName).toBe("nutrition-recipe-agent.md");
    expect(result.mealIdeas?.generationMode).toBe("ai");
    expect(result.mealIdeas?.providerLabel).toBe("NVIDIA");
    expect(result.mealIdeas?.note).toContain("pantry-first");
    expect(result.mealIdeas?.suggestions).toHaveLength(1);
    expect(result.mealIdeas?.suggestions[0]?.title).toBe("Egg Fried Rice Bowl");
  });

  it("uses the single-recipe AI path for direct recipe requests", async () => {
    shouldUseLlmRefinementMock.mockReturnValue(true);
    generateStructuredOutputMock.mockResolvedValue({
      note: "Built a pantry-first version of the dish you asked for.",
      recipe: {
        title: "Creamy Chicken Spinach Pasta",
        summary: "A simple creamy pasta built from chicken, spinach, and yogurt.",
        ingredients: [
          "200 g chicken breast, cut into bite-size pieces",
          "75 g dry pasta",
          "1 cup spinach",
          "1/2 cup greek yogurt",
        ],
        method: [
          "Bring a pot of water to a boil and cook the pasta until tender, about 8 to 10 minutes.",
          "Heat a pan over medium heat and cook the chicken for 5 to 6 minutes until no pink remains.",
          "Lower the heat, stir in the spinach and yogurt, then fold in the drained pasta.",
          "Stir for 1 minute until the sauce coats the pasta, then serve right away.",
        ],
        tips: ["Add a splash of pasta water if the sauce gets too thick."],
        tags: ["pasta", "high_protein", "dinner"],
        estimatedMinutes: 20,
        mealType: "dinner",
      },
    });

    const agent = new NutritionAgent();
    const result = await agent.execute("user_1", {
      user: makeUser() as never,
      pantryItems: [{ name: "chicken breast" }, { name: "pasta" }, { name: "spinach" }, { name: "greek yogurt" }] as never,
      mealIdeaQuery: "I want to make a creamy chicken pasta with spinach.",
      generateMealIdeas: true,
    });

    expect(generateStructuredOutputMock).toHaveBeenCalledTimes(1);
    expect(generateStructuredOutputMock.mock.calls[0]?.[0]?.promptFileName).toBe("nutrition-recipe-agent.md");
    expect(result.mealIdeas?.generationMode).toBe("ai");
    expect(result.mealIdeas?.suggestions).toHaveLength(1);
    expect(result.mealIdeas?.suggestions[0]?.title).toBe("Creamy Chicken Spinach Pasta");
    expect(result.mealIdeas?.suggestions[0]?.ingredients[0]).toContain("200 g chicken breast");
    expect(result.mealIdeas?.suggestions[0]?.method[0]).toContain("Bring a pot of water");
  });
});
