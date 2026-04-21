import { z } from "zod";
import { BaseAgent } from "@/lib/agents/base";
import type { NutritionAgentInput, NutritionAgentOutput } from "@/lib/agents/contracts";
import { shouldUseLlmRefinement } from "@/lib/agents/runtime";
import { generateStructuredOutput } from "@/lib/llm/structured";
import { calculateCalorieTarget } from "@/lib/nutrition/calories";
import { buildPantryMealIdeas, parseMealLog } from "@/lib/nutrition/parser";

const llmMealLogSchema = z.object({
  note: z.string(),
  assumptions: z.array(z.string()),
  items: z
    .array(
      z.object({
        label: z.string(),
        quantityText: z.string().optional(),
        calories: z.number(),
        proteinG: z.number(),
        carbsG: z.number(),
        fatG: z.number(),
      }),
    )
    .min(1),
  confidence: z.number(),
});

const llmMealIdeasSchema = z.object({
  note: z.string(),
  suggestions: z
    .array(
      z.object({
        title: z.string(),
        summary: z.string(),
        ingredients: z.array(z.string()),
        method: z.array(z.string()),
        tips: z.array(z.string()),
        tags: z.array(z.string()),
        estimatedMinutes: z.number(),
        mealType: z.enum(["breakfast", "lunch", "dinner", "snack", "any"]),
      }),
    )
    .min(3),
});

const llmSingleRecipeSchema = z.object({
  note: z.string(),
  recipe: z.object({
    title: z.string(),
    summary: z.string(),
    ingredients: z.array(z.string()).min(3),
    method: z.array(z.string()).min(4),
    tips: z.array(z.string()),
    tags: z.array(z.string()),
    estimatedMinutes: z.number(),
    mealType: z.enum(["breakfast", "lunch", "dinner", "snack", "any"]),
  }),
});

function normalizeText(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function tokenize(value: string) {
  return normalizeText(value)
    .split(" ")
    .map((token) => token.trim())
    .filter((token) => token.length > 2);
}

function dedupeStrings(values: string[]) {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}

function round(value: number, precision = 1) {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
}

function hasExplicitPortionCue(value: string) {
  return /\b(slice|slices|serving|servings|piece|pieces|half|halves|quarter|quarters|third|thirds|cup|cups|tbsp|tablespoon|tablespoons|tsp|teaspoon|teaspoons|gram|grams|kg|g|oz|ounce|ounces|lb|lbs)\b/.test(
    value,
  );
}

function shouldAllowLargeMealLogCorrection(
  rawText: string,
  fallback: NonNullable<NutritionAgentOutput["mealLog"]>,
) {
  const normalized = normalizeText(rawText);
  if (!normalized || hasExplicitPortionCue(normalized)) {
    return false;
  }

  const parsedItems = Array.isArray(fallback.parsedItems) ? fallback.parsedItems : [];
  const parsedLabels = new Set(
    parsedItems
      .map((item) =>
        item && typeof item === "object" && "label" in item && typeof item.label === "string"
          ? item.label.toLowerCase()
          : null,
      )
      .filter((label): label is string => Boolean(label)),
  );
  if (parsedLabels.has("pizza_slice") && /\bpizza\b/.test(normalized)) {
    return /\b(frozen|whole|full|entire|big|large|xl|family)\b/.test(normalized) || /\b(?:\d+|one)\b.*\bpizza\b/.test(normalized);
  }

  return false;
}

function providerLabel() {
  const configuredProvider = (process.env.LLM_PROVIDER ?? "mock").toLowerCase();
  if (configuredProvider === "nvidia") {
    return "NVIDIA";
  }
  if (configuredProvider === "openai") {
    return "OpenAI";
  }
  return "Local rules";
}

function buildRecipeRequest(input: NutritionAgentInput, fallbackQuery?: string) {
  const query = input.mealIdeaQuery?.trim();
  if (query) {
    return query;
  }

  const goal = input.user.nutritionGoal.toLowerCase();
  if (goal === "cut") {
    return "Create one filling, pantry-first recipe that is high in protein and moderate in calories.";
  }
  if (goal === "bulk") {
    return "Create one pantry-first recipe that is high in protein and easy to eat as a full meal.";
  }
  return fallbackQuery?.trim() || "Create one pantry-first recipe that is practical, balanced, and easy to cook.";
}

function isSpecificRecipeRequest(query: string) {
  const normalized = normalizeText(query);
  if (!normalized) {
    return false;
  }
  return /\b(i want to make|make me|recipe for|how do i make|i want|cook me|create a recipe|make a)\b/.test(normalized);
}

function ingredientMatchesPantryItem(ingredient: string, pantryItem: string) {
  const normalizedIngredient = normalizeText(ingredient);
  const normalizedPantry = normalizeText(pantryItem);
  if (!normalizedIngredient || !normalizedPantry) {
    return false;
  }
  if (normalizedIngredient.includes(normalizedPantry) || normalizedPantry.includes(normalizedIngredient)) {
    return true;
  }

  const ingredientTokens = new Set(tokenize(normalizedIngredient));
  return tokenize(normalizedPantry).some((token) => ingredientTokens.has(token));
}

function analyzeCoverage(ingredients: string[], pantry: string[]) {
  const pantryUsed = new Set<string>();
  const missing: string[] = [];

  for (const ingredient of ingredients) {
    const match = pantry.find((pantryItem) => ingredientMatchesPantryItem(ingredient, pantryItem));
    if (match) {
      pantryUsed.add(match);
    } else {
      missing.push(ingredient);
    }
  }

  return {
    pantryCoverage: ingredients.length === 0 ? 1 : Math.round((pantryUsed.size / ingredients.length) * 100) / 100,
    pantryUsed: Array.from(pantryUsed),
    missingPantryItems: missing.slice(0, 6),
  };
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function sanitizeLlmMealLog(
  llmMealLog: z.infer<typeof llmMealLogSchema>,
  fallback: NonNullable<NutritionAgentOutput["mealLog"]>,
  rawText: string,
): NonNullable<NutritionAgentOutput["mealLog"]> {
  const items = llmMealLog.items.map((item) => ({
    label: item.label.trim(),
    quantityText: item.quantityText?.trim() || null,
    calories: Math.max(0, Math.round(item.calories)),
    proteinG: Math.max(0, round(item.proteinG)),
    carbsG: Math.max(0, round(item.carbsG)),
    fatG: Math.max(0, round(item.fatG)),
  }));

  const totals = items.reduce(
    (acc, item) => {
      acc.calories += item.calories;
      acc.proteinG += item.proteinG;
      acc.carbsG += item.carbsG;
      acc.fatG += item.fatG;
      return acc;
    },
    { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 },
  );

  const roundedTotals = {
    calories: Math.round(totals.calories),
    proteinG: round(totals.proteinG),
    carbsG: round(totals.carbsG),
    fatG: round(totals.fatG),
  };

  if (roundedTotals.calories <= 0) {
    return fallback;
  }

  const fallbackCalories = Math.max(1, fallback.calories);
  const calorieDrift = Math.abs(roundedTotals.calories - fallback.calories) / fallbackCalories;
  const allowLargeCorrection = shouldAllowLargeMealLogCorrection(rawText, fallback);
  if (
    !allowLargeCorrection &&
    fallback.confidence >= 0.95 &&
    calorieDrift > 0.45 &&
    llmMealLog.confidence < fallback.confidence
  ) {
    return fallback;
  }

  return {
    ...roundedTotals,
    confidence: round(Math.max(0.2, Math.min(0.99, llmMealLog.confidence)), 2),
    estimationMode: "ai",
    providerLabel: providerLabel(),
    estimationNote: llmMealLog.note.trim(),
    assumptions: dedupeStrings(llmMealLog.assumptions),
    parsedItems: items,
  };
}

function sanitizeLlmMealIdeas(
  llmIdeas: z.infer<typeof llmMealIdeasSchema>,
  pantry: string[],
  fallback: NonNullable<NutritionAgentOutput["mealIdeas"]>,
): NonNullable<NutritionAgentOutput["mealIdeas"]> {
  const suggestions = llmIdeas.suggestions.map((idea, index) => {
    const ingredients = dedupeStrings(idea.ingredients);
    const coverage = analyzeCoverage(ingredients, pantry);

    return {
      key: `${slugify(idea.title)}-${index + 1}`,
      title: idea.title.trim(),
      summary: idea.summary.trim(),
      ingredients,
      method: dedupeStrings(idea.method),
      tips: dedupeStrings(idea.tips),
      tags: dedupeStrings(idea.tags.map((tag) => tag.toLowerCase())),
      estimatedMinutes: Math.max(5, Math.min(60, Math.round(idea.estimatedMinutes))),
      mealType: idea.mealType,
      pantryCoverage: coverage.pantryCoverage,
      pantryUsed: coverage.pantryUsed,
      missingPantryItems: coverage.missingPantryItems,
    };
  });

  return {
    ...fallback,
    generationMode: "ai",
    providerLabel: providerLabel(),
    note: llmIdeas.note.trim() || fallback.note,
    suggestions: suggestions.length > 0 ? suggestions : fallback.suggestions,
  };
}

function sanitizeSingleRecipe(
  recipe: z.infer<typeof llmSingleRecipeSchema>["recipe"],
  pantry: string[],
  index = 1,
) {
  const ingredients = dedupeStrings(recipe.ingredients);
  const coverage = analyzeCoverage(ingredients, pantry);

  return {
    key: `${slugify(recipe.title)}-${index}`,
    title: recipe.title.trim(),
    summary: recipe.summary.trim(),
    ingredients,
    method: dedupeStrings(recipe.method),
    tips: dedupeStrings(recipe.tips),
    tags: dedupeStrings(recipe.tags.map((tag) => tag.toLowerCase())),
    estimatedMinutes: Math.max(5, Math.min(60, Math.round(recipe.estimatedMinutes))),
    mealType: recipe.mealType,
    pantryCoverage: coverage.pantryCoverage,
    pantryUsed: coverage.pantryUsed,
    missingPantryItems: coverage.missingPantryItems,
  };
}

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
      estimationMode: "deterministic",
      providerLabel: "Local rules",
      estimationNote: parsed.confidence < 0.85 ? "Used local food matches for a best-effort estimate." : undefined,
      assumptions: [],
      parsedItems: parsed.items,
    };
  }

  if (input.generateMealIdeas && input.pantryItems) {
    const deterministicIdeas = buildPantryMealIdeas(input.pantryItems, input.user.nutritionGoal, input.mealIdeaQuery ?? "");
    response.mealIdeas = {
      ...deterministicIdeas,
      note:
        deterministicIdeas.suggestions.length > 0
          ? input.mealIdeaQuery?.trim()
            ? `Showing one pantry-first recipe for "${input.mealIdeaQuery.trim()}". Change the prompt to get a different dish.`
            : "Showing one pantry-first recipe from your groceries. Add a prompt to steer the result."
          : deterministicIdeas.note,
      suggestions: deterministicIdeas.suggestions.slice(0, 1),
      generationMode: "deterministic",
      providerLabel: "Local rules",
    };
  }

  return response;
}

export class NutritionAgent extends BaseAgent<NutritionAgentInput, NutritionAgentOutput> {
  constructor() {
    super("NutritionAgent");
  }

  async execute(_userId: string, input: NutritionAgentInput): Promise<NutritionAgentOutput> {
    const deterministic = runNutritionDeterministic(input);
    if (!shouldUseLlmRefinement()) {
      return deterministic;
    }

    const response: NutritionAgentOutput = {
      ...deterministic,
    };

    if (input.rawText && deterministic.mealLog) {
      const llmMealLog = await generateStructuredOutput({
        promptFileName: "nutrition-meal-log-agent.md",
        userPrompt: [
          "Return JSON only.",
          `Meal: ${input.rawText}`,
          `Deterministic draft items: ${JSON.stringify(deterministic.mealLog.parsedItems)}`,
          `Deterministic draft totals: calories=${deterministic.mealLog.calories}, proteinG=${deterministic.mealLog.proteinG}, carbsG=${deterministic.mealLog.carbsG}, fatG=${deterministic.mealLog.fatG}, confidence=${deterministic.mealLog.confidence}`,
          "Before returning, verify each item satisfies: (proteinG * 4) + (carbsG * 4) + (fatG * 9) ≈ calories (within 10%). Adjust macros to match calories if not.",
          "Return shape: { note, assumptions, items: [{ label, quantityText, calories, proteinG, carbsG, fatG }], confidence }",
        ].join("\n"),
        schema: llmMealLogSchema,
        temperature: 0.1,
        maxOutputTokens: 1100,
      });

      if (llmMealLog) {
        response.mealLog = sanitizeLlmMealLog(llmMealLog, deterministic.mealLog, input.rawText);
      }
    }

    if (input.generateMealIdeas && input.pantryItems && deterministic.mealIdeas) {
      const pantryNames = dedupeStrings(input.pantryItems.map((item) => item.name.toLowerCase()));
      const llmRecipe = await generateStructuredOutput({
        promptFileName: "nutrition-recipe-agent.md",
        userPrompt: [
          "Return JSON only.",
          `User recipe request: ${buildRecipeRequest(input, deterministic.mealIdeas.note)}`,
          `Is direct dish request: ${input.mealIdeaQuery?.trim() ? isSpecificRecipeRequest(input.mealIdeaQuery) : false}`,
          `Goal: ${input.user.nutritionGoal}`,
          `Pantry items: ${JSON.stringify(input.pantryItems.map((item) => item.name))}`,
          `Pantry summary: ${JSON.stringify(deterministic.mealIdeas.pantrySummary)}`,
          `Deterministic reference recipe: ${JSON.stringify(deterministic.mealIdeas.suggestions[0] ?? null)}`,
          "Return one pantry-aware recipe only.",
          "Answer the user request directly. If the request is broad, choose the most practical pantry-first recipe.",
          "Ingredients should include quantities or serving guidance whenever possible.",
          "Method steps must be explicit enough for a beginner to follow without guessing.",
          "Return shape: { note, recipe: { title, summary, ingredients, method, tips, tags, estimatedMinutes, mealType } }",
        ].join("\n"),
        schema: llmSingleRecipeSchema,
        temperature: 0.3,
        maxOutputTokens: 1200,
      });

      if (llmRecipe) {
        response.mealIdeas = {
          ...deterministic.mealIdeas,
          generationMode: "ai",
          providerLabel: providerLabel(),
          note: llmRecipe.note.trim() || deterministic.mealIdeas.note,
          suggestions: [sanitizeSingleRecipe(llmRecipe.recipe, pantryNames, 1)],
        };
      }
    }

    return response;
  }
}
