import { BaseAgent } from "@/lib/agents/base";
import { calculateCalorieTarget } from "@/lib/nutrition/calories";
import { buildPantryMealPlan, parseMealLog } from "@/lib/nutrition/parser";
import type { NutritionAgentInput, NutritionAgentOutput } from "@/lib/agents/contracts";

export function runNutritionDeterministic(input: NutritionAgentInput): NutritionAgentOutput {
  const caloriesTarget = calculateCalorieTarget({
    sex: input.user.sex,
    age: input.user.age,
    heightCm: input.user.heightCm,
    weightKg: undefined,
    activityLevel: input.user.activityLevel,
    goal: input.user.nutritionGoal,
    targetRateKgPerWeek: input.user.targetRateKgPerWeek,
    overrideCalories: input.user.calorieTargetOverride,
  });

  const response: NutritionAgentOutput = {
    caloriesTarget,
  };

  if (input.rawText) {
    const parsed = parseMealLog(input.rawText);
    response.mealLog = {
      calories: parsed.totals.calories,
      proteinG: parsed.totals.protein,
      carbsG: parsed.totals.carbs,
      fatG: parsed.totals.fat,
      confidence: parsed.confidence,
      parsedItems: parsed.items,
    };
  }

  if (input.pantryItems) {
    response.mealPlan = buildPantryMealPlan(input.pantryItems, input.user.nutritionGoal);
  }

  return response;
}

export class NutritionAgent extends BaseAgent<NutritionAgentInput, NutritionAgentOutput> {
  constructor() {
    super("NutritionAgent");
  }

  async execute(_userId: string, input: NutritionAgentInput): Promise<NutritionAgentOutput> {
    return runNutritionDeterministic(input);
  }
}
