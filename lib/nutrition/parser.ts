import { FOOD_TABLE } from "@/lib/nutrition/foodTable";

export type ParsedMealItem = {
  label: string;
  quantity: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  matched: boolean;
};

export type ParsedMealResult = {
  items: ParsedMealItem[];
  totals: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  };
  confidence: number;
  unmatchedTokens: string[];
};

export type PantryLike = {
  name: string;
};

export type MealRecipe = {
  key: string;
  title: string;
  summary: string;
  ingredients: string[];
  method: string[];
  tips: string[];
  pantryCoverage: number;
  pantryUsed: string[];
  missingPantryItems: string[];
  tags: string[];
  estimatedMinutes: number;
  mealType: "breakfast" | "lunch" | "dinner" | "snack" | "any";
};

export type PantrySummary = {
  proteins: string[];
  carbs: string[];
  vegetables: string[];
  fruits: string[];
  fats: string[];
  dairy: string[];
  sauces: string[];
  breads: string[];
  staples: string[];
};

export type PantryMealIdeas = {
  query: string;
  note: string;
  pantrySummary: PantrySummary;
  suggestions: MealRecipe[];
  shoppingListGaps: string[];
};

export type MealVariant = {
  id: "cheaper" | "higher_protein" | "faster_prep";
  title: string;
  summary: string;
  pantryCoverage: number;
  pantryUsed: string[];
  missingPantryItems: string[];
  ingredients: string[];
  method: string[];
  tips: string[];
};

type MealIdeaPreferences = {
  mealType: MealRecipe["mealType"];
  styles: string[];
  prioritizeFast: boolean;
  prioritizeCheap: boolean;
  prioritizeHighProtein: boolean;
  vegetarian: boolean;
  maxMinutes: number | null;
};

type RecipeDraft = {
  title: string;
  summary: string;
  ingredients: string[];
  method: string[];
  tips: string[];
  tags: string[];
  estimatedMinutes: number;
  mealType: MealRecipe["mealType"];
};

function round(value: number, precision = 1) {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
}

function splitMealText(raw: string) {
  return raw
    .toLowerCase()
    .split(/,| and |\+| with |;|\n| & /)
    .map((token) => token.trim())
    .filter(Boolean);
}

function normalizeUnit(unit: string | undefined) {
  if (!unit) {
    return null;
  }
  const normalized = unit.trim().toLowerCase();
  if (["g", "gram", "grams"].includes(normalized)) return "g";
  if (["kg", "kilogram", "kilograms"].includes(normalized)) return "kg";
  if (["oz", "ounce", "ounces"].includes(normalized)) return "oz";
  if (["lb", "lbs", "pound", "pounds"].includes(normalized)) return "lb";
  if (["cup", "cups"].includes(normalized)) return "cup";
  if (["tbsp", "tablespoon", "tablespoons"].includes(normalized)) return "tbsp";
  if (["tsp", "teaspoon", "teaspoons"].includes(normalized)) return "tsp";
  if (["slice", "slices"].includes(normalized)) return "slice";
  if (["piece", "pieces"].includes(normalized)) return "piece";
  if (["serving", "servings"].includes(normalized)) return "serving";
  return normalized;
}

function extractQuantityAndUnit(token: string) {
  const attachedUnitMatch = token.match(
    /^(\d+(?:\.\d+)?)(kg|g|oz|lb|lbs|cup|cups|tbsp|tsp|slice|slices|piece|pieces|serving|servings)\s+/,
  );
  if (attachedUnitMatch) {
    return {
      quantity: Number(attachedUnitMatch[1]),
      unit: normalizeUnit(attachedUnitMatch[2]),
      remainder: token.replace(attachedUnitMatch[0], "").trim(),
    };
  }

  const match = token.match(
    /^(\d+(?:\.\d+)?)(?:\s+(kg|g|gram|grams|oz|ounce|ounces|lb|lbs|cup|cups|tbsp|tablespoon|tablespoons|tsp|teaspoon|teaspoons|slice|slices|piece|pieces|serving|servings))?\s+/,
  );
  if (!match) {
    return { quantity: 1, unit: null, remainder: token };
  }
  return {
    quantity: Number(match[1]),
    unit: normalizeUnit(match[2]),
    remainder: token.replace(match[0], "").trim(),
  };
}

function quantityFactor(foodKey: string, quantity: number, unit: string | null) {
  if (!unit) {
    return quantity;
  }

  const key = foodKey.toLowerCase();
  if (key.includes("_100g")) {
    if (unit === "g") return quantity / 100;
    if (unit === "kg") return quantity * 10;
    if (unit === "oz") return (quantity * 28.3495) / 100;
    if (unit === "lb") return (quantity * 453.592) / 100;
  }

  if (key.includes("_cup") && unit === "cup") {
    return quantity;
  }

  if (key.includes("_tbsp")) {
    if (unit === "tbsp") return quantity;
    if (unit === "tsp") return quantity / 3;
  }

  if (key.includes("_slice") && unit === "slice") {
    return quantity;
  }

  if (key.includes("_piece") && (unit === "piece" || unit === "slice")) {
    return quantity;
  }

  if (key.includes("_serving") && unit === "serving") {
    return quantity;
  }

  return quantity;
}

function matchFood(token: string) {
  for (const [foodKey, foodData] of Object.entries(FOOD_TABLE)) {
    if (foodData.aliases.some((alias) => token.includes(alias))) {
      return { foodKey, foodData };
    }
  }
  return null;
}

export function parseMealLog(raw: string): ParsedMealResult {
  const tokens = splitMealText(raw);
  const items: ParsedMealItem[] = [];
  const unmatchedTokens: string[] = [];

  for (const token of tokens) {
    const { quantity, unit, remainder } = extractQuantityAndUnit(token);
    const match = matchFood(remainder);
    if (!match) {
      unmatchedTokens.push(token);
      items.push({
        label: remainder,
        quantity,
        calories: 0,
        protein: 0,
        carbs: 0,
        fat: 0,
        matched: false,
      });
      continue;
    }

    const factor = quantityFactor(match.foodKey, quantity, unit);
    items.push({
      label: match.foodKey,
      quantity,
      calories: round(match.foodData.calories * factor),
      protein: round(match.foodData.protein * factor),
      carbs: round(match.foodData.carbs * factor),
      fat: round(match.foodData.fat * factor),
      matched: true,
    });
  }

  const totals = items.reduce(
    (acc, item) => {
      acc.calories += item.calories;
      acc.protein += item.protein;
      acc.carbs += item.carbs;
      acc.fat += item.fat;
      return acc;
    },
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );

  const confidence = tokens.length === 0 ? 0 : round((tokens.length - unmatchedTokens.length) / tokens.length, 2);
  return {
    items,
    unmatchedTokens,
    confidence,
    totals: {
      calories: Math.round(totals.calories),
      protein: round(totals.protein),
      carbs: round(totals.carbs),
      fat: round(totals.fat),
    },
  };
}

function titleCaseWords(value: string) {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function createEmptySummary(): PantrySummary {
  return {
    proteins: [],
    carbs: [],
    vegetables: [],
    fruits: [],
    fats: [],
    dairy: [],
    sauces: [],
    breads: [],
    staples: [],
  };
}

function addUnique(target: string[], value: string) {
  if (!target.includes(value)) {
    target.push(value);
  }
}

function isKeywordMatch(value: string, keywords: string[]) {
  const normalized = normalizeText(value);
  return keywords.some((keyword) => normalized.includes(keyword));
}

function summarizePantry(pantryItems: PantryLike[]): PantrySummary {
  const summary = createEmptySummary();

  for (const item of pantryItems) {
    const name = item.name.trim();
    if (!name) {
      continue;
    }
    const normalized = normalizeText(name);

    if (isKeywordMatch(normalized, ["chicken", "turkey", "beef", "salmon", "tuna", "shrimp", "tofu", "tempeh", "egg", "eggs", "lentil", "chickpea", "bean", "greek yogurt", "yogurt", "cottage cheese", "protein powder", "whey", "cheese"])) {
      addUnique(summary.proteins, name);
    }
    if (isKeywordMatch(normalized, ["rice", "pasta", "potato", "sweet potato", "oats", "oatmeal", "quinoa", "noodle", "bread", "toast", "tortilla", "wrap", "bagel"])) {
      addUnique(summary.carbs, name);
    }
    if (isKeywordMatch(normalized, ["bread", "toast", "bagel"])) {
      addUnique(summary.breads, name);
    }
    if (isKeywordMatch(normalized, ["spinach", "broccoli", "pepper", "onion", "tomato", "mushroom", "carrot", "salad", "lettuce", "vegetable", "veggie", "cucumber", "zucchini", "cauliflower"])) {
      addUnique(summary.vegetables, name);
    }
    if (isKeywordMatch(normalized, ["banana", "apple", "berries", "berry", "orange", "fruit", "avocado"])) {
      addUnique(summary.fruits, name);
    }
    if (isKeywordMatch(normalized, ["olive oil", "butter", "peanut butter", "almond", "walnut", "cashew", "avocado", "chia"])) {
      addUnique(summary.fats, name);
    }
    if (isKeywordMatch(normalized, ["milk", "greek yogurt", "yogurt", "cottage cheese", "cheese"])) {
      addUnique(summary.dairy, name);
    }
    if (isKeywordMatch(normalized, ["soy sauce", "salsa", "hot sauce", "ketchup", "mayo", "mustard", "bbq", "lemon", "honey", "garlic", "curry"])) {
      addUnique(summary.sauces, name);
    }
    if (isKeywordMatch(normalized, ["salt", "pepper", "spice", "garlic", "onion powder", "stock", "broth", "frozen", "canned"])) {
      addUnique(summary.staples, name);
    }
  }

  return summary;
}

function takeSome(values: string[], count: number) {
  return values.slice(0, count);
}

function pickMealType(query: string): MealRecipe["mealType"] {
  const normalized = normalizeText(query);
  if (/(breakfast|morning)/.test(normalized)) return "breakfast";
  if (/(lunch|midday)/.test(normalized)) return "lunch";
  if (/(dinner|evening|supper)/.test(normalized)) return "dinner";
  if (/(snack|pre workout|post workout|dessert)/.test(normalized)) return "snack";
  return "any";
}

function parseMealIdeaPreferences(query: string): MealIdeaPreferences {
  const normalized = normalizeText(query);
  const styles: string[] = [];
  for (const style of ["bowl", "stir fry", "pasta", "wrap", "taco", "omelet", "scramble", "salad", "smoothie", "oats", "toast", "potato"]) {
    if (normalized.includes(style)) {
      styles.push(style.replace(/\s+/g, "_"));
    }
  }

  const minuteMatch = normalized.match(/(\d+)\s*(?:min|minute)/);

  return {
    mealType: pickMealType(normalized),
    styles,
    prioritizeFast: /(fast|quick|easy|simple|lazy|low effort|10 min|15 min|20 min)/.test(normalized),
    prioritizeCheap: /(cheap|budget|affordable|low cost)/.test(normalized),
    prioritizeHighProtein: /(high protein|protein|muscle|bulk|post workout)/.test(normalized),
    vegetarian: /(vegetarian|veggie|meatless)/.test(normalized),
    maxMinutes: minuteMatch ? Math.max(5, Number(minuteMatch[1])) : null,
  };
}

function isMeatProtein(value: string) {
  return isKeywordMatch(value, ["chicken", "turkey", "beef", "salmon", "tuna", "shrimp"]);
}

function filterProteins(summary: PantrySummary, preferences: MealIdeaPreferences) {
  if (!preferences.vegetarian) {
    return summary.proteins;
  }
  return summary.proteins.filter((protein) => !isMeatProtein(protein));
}

function createRecipeFromDraft(draft: RecipeDraft, pantry: string[], index: number): MealRecipe {
  const cleanedIngredients = dedupeStrings(draft.ingredients);
  const coverage = analyzePantryCoverage(cleanedIngredients, pantry);

  return {
    key: `${slugify(draft.title)}-${index}`,
    title: draft.title,
    summary: draft.summary,
    ingredients: cleanedIngredients,
    method: buildDetailedMethod({ ...draft, ingredients: cleanedIngredients }),
    tips: draft.tips,
    pantryCoverage: coverage.pantryCoverage,
    pantryUsed: coverage.pantryUsed,
    missingPantryItems: coverage.missingPantryItems,
    tags: dedupeStrings(draft.tags),
    estimatedMinutes: draft.estimatedMinutes,
    mealType: draft.mealType,
  };
}

function dedupeRecipeDrafts(drafts: RecipeDraft[]) {
  const seen = new Set<string>();
  const result: RecipeDraft[] = [];

  for (const draft of drafts) {
    const key = `${slugify(draft.title)}|${draft.ingredients.map((ingredient) => normalizeText(ingredient)).sort().join("|")}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(draft);
  }

  return result;
}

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
  return Array.from(
    new Set(
      values
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  );
}

function findRecipeIngredient(ingredients: string[], keywords: string[]) {
  return ingredients.find((ingredient) => isKeywordMatch(ingredient, keywords)) ?? null;
}

function findRecipeIngredients(ingredients: string[], keywords: string[], count = 2) {
  return ingredients.filter((ingredient) => isKeywordMatch(ingredient, keywords)).slice(0, count);
}

function joinRecipeItems(values: string[], fallback: string) {
  if (values.length === 0) {
    return fallback;
  }
  if (values.length === 1) {
    return values[0];
  }
  if (values.length === 2) {
    return `${values[0]} and ${values[1]}`;
  }
  return `${values.slice(0, -1).join(", ")}, and ${values[values.length - 1]}`;
}

function buildDetailedMethod(draft: RecipeDraft) {
  const ingredients = dedupeStrings(draft.ingredients);
  const protein = findRecipeIngredient(ingredients, [
    "chicken",
    "turkey",
    "beef",
    "salmon",
    "tuna",
    "shrimp",
    "tofu",
    "tempeh",
    "egg",
    "eggs",
    "lentil",
    "chickpea",
    "bean",
    "greek yogurt",
    "yogurt",
    "cottage cheese",
    "protein powder",
    "whey",
  ]);
  const carb = findRecipeIngredient(ingredients, [
    "rice",
    "pasta",
    "spaghetti",
    "noodle",
    "potato",
    "sweet potato",
    "oats",
    "oatmeal",
    "quinoa",
    "bread",
    "toast",
    "bagel",
    "tortilla",
    "wrap",
  ]);
  const vegetables = findRecipeIngredients(ingredients, [
    "spinach",
    "broccoli",
    "pepper",
    "onion",
    "tomato",
    "mushroom",
    "carrot",
    "salad",
    "lettuce",
    "vegetable",
    "veggie",
    "cucumber",
    "zucchini",
    "cauliflower",
  ]);
  const fruit = findRecipeIngredient(ingredients, ["banana", "apple", "berries", "berry", "orange", "fruit", "avocado"]);
  const sauce = findRecipeIngredients(ingredients, [
    "soy sauce",
    "salsa",
    "hot sauce",
    "ketchup",
    "mayo",
    "mustard",
    "bbq",
    "lemon",
    "honey",
    "garlic",
    "curry",
    "yogurt",
    "olive oil",
    "cheese",
  ]);

  if (draft.tags.includes("shake")) {
    return [
      `Add ${joinRecipeItems(ingredients.slice(0, Math.min(ingredients.length, 3)), "your ingredients")} to a blender or shaker.`,
      "Blend or shake for 20 to 30 seconds until smooth and fully mixed.",
      "Taste once and add a splash of water or milk if the texture is too thick.",
      "Pour into a glass and drink right away.",
    ];
  }

  if (draft.tags.includes("salad")) {
    return [
      `Wash and chop ${joinRecipeItems(vegetables, "the vegetables")} into bite-size pieces and add them to a large bowl.`,
      protein
        ? `Cook or reheat ${protein} over medium heat until hot and fully cooked, then let it rest for 1 minute.`
        : "Prepare the protein you want to use so it is ready to add to the bowl.",
      `Add the protein to the bowl${sauce.length > 0 ? ` with ${joinRecipeItems(sauce, "your dressing")}` : ""}. Toss until everything is lightly coated.`,
      carb
        ? `Serve the salad with ${carb} on the side or fold it in before eating.`
        : "Serve right away while the vegetables are crisp.",
    ];
  }

  if (draft.tags.includes("scramble")) {
    return [
      `Set a medium pan over medium heat. Add a small amount of oil, then add ${joinRecipeItems(vegetables, "any chopped vegetables")} and cook for 2 to 3 minutes until softened.`,
      protein
        ? `Add ${protein} to the pan and stir slowly for 2 to 4 minutes until it is cooked through and no longer wet.`
        : "Add the main protein to the pan and cook until it is fully set.",
      sauce.length > 0
        ? `Stir in ${joinRecipeItems(sauce, "seasoning")} for the last 30 seconds so the mixture is evenly coated.`
        : "Add salt and pepper, then stir once more so the seasoning is spread evenly.",
      carb
        ? `Serve the scramble hot with ${carb} on the side.`
        : "Serve the scramble hot as soon as it is cooked.",
    ];
  }

  if (draft.tags.includes("pasta")) {
    return [
      `Fill a medium pot with water and bring it to a boil over high heat. Add ${carb ?? "the pasta"} and cook until tender, usually 8 to 10 minutes, then drain.`,
      protein
        ? `While the pasta cooks, heat a large pan over medium heat. Add ${protein} and cook for 4 to 6 minutes, turning as needed, until cooked through.`
        : "While the pasta cooks, heat a large pan over medium heat and get the rest of the ingredients ready.",
      `Add ${joinRecipeItems(vegetables, "the vegetables")} to the pan and cook for 2 to 3 minutes until softened.${sauce.length > 0 ? ` Stir in ${joinRecipeItems(sauce, "the sauce ingredients")}.` : ""}`,
      "Add the drained pasta to the pan and stir for 1 minute until everything is evenly mixed and hot, then serve.",
    ];
  }

  if (draft.tags.includes("stir_fry") || draft.tags.includes("fried_rice")) {
    return [
      carb
        ? `Cook or reheat ${carb} first so it is ready when the pan is hot.`
        : "Measure and prep all ingredients before heating the pan.",
      protein
        ? `Heat a large pan over medium-high heat. Add ${protein} and cook for 4 to 6 minutes until browned and cooked through.`
        : "Heat a large pan over medium-high heat and add the main protein ingredient first.",
      `Add ${joinRecipeItems(vegetables, "the vegetables")} and stir for 2 to 4 minutes until tender but not mushy.${sauce.length > 0 ? ` Add ${joinRecipeItems(sauce, "the sauce")} and stir again.` : ""}`,
      carb
        ? `Fold in ${carb} and cook for 1 more minute until hot, then serve immediately.`
        : "Cook for 1 more minute until everything is hot, then serve immediately.",
    ];
  }

  if (draft.tags.includes("wrap") || draft.tags.includes("portable")) {
    return [
      `Prepare the filling first by cooking or reheating ${protein ?? "the main filling"} until hot all the way through.`,
      vegetables.length > 0
        ? `Cut ${joinRecipeItems(vegetables, "the vegetables")} into small pieces so the wrap is easy to fold and eat.`
        : "Cut any fresh add-ins into small pieces so the wrap stays easy to fold.",
      `Warm ${carb ?? "the wrap or bread"} in a dry pan for 20 to 30 seconds per side so it becomes soft and flexible.`,
      `Place the filling in the center, add ${sauce.length > 0 ? joinRecipeItems(sauce, "sauce") : "any sauce you want"}, fold tightly, and serve warm.`,
    ];
  }

  if (draft.tags.includes("potato")) {
    return [
      `Cook ${carb ?? "the potato"} until soft in the center, either by baking or microwaving until a fork slides in easily.`,
      protein
        ? `While the potato cooks, heat a pan over medium heat and cook ${protein} until fully cooked through.`
        : "While the potato cooks, prepare the main topping in a separate pan.",
      `Add ${joinRecipeItems(vegetables, "the vegetables")} to the pan and cook for 2 to 3 minutes until softened.${sauce.length > 0 ? ` Stir in ${joinRecipeItems(sauce, "the sauce ingredients")}.` : ""}`,
      "Split the potato open, spoon the filling over the top, and serve while hot.",
    ];
  }

  if (draft.tags.includes("bowl")) {
    return [
      carb
        ? `Cook or reheat ${carb} first so the base is ready.`
        : "Get the bowl base ready first so the rest of the ingredients can go on top.",
      protein
        ? `Heat a pan over medium heat and cook ${protein} for 4 to 6 minutes until fully cooked and hot.`
        : "Heat the main protein or topping until it is hot and ready to serve.",
      `Cook or reheat ${joinRecipeItems(vegetables, "the vegetables")} until softened.${sauce.length > 0 ? ` Add ${joinRecipeItems(sauce, "the sauce ingredients")} at the end.` : ""}`,
      `Build the bowl by adding ${carb ?? "the base"} first, then the protein and vegetables. Serve right away.`,
    ];
  }

  if (draft.mealType === "snack" || draft.mealType === "breakfast") {
    return [
      `Set out ${joinRecipeItems(ingredients.slice(0, Math.min(ingredients.length, 4)), "the ingredients")} so everything is ready before you start.`,
      fruit
        ? `Slice or prepare ${fruit} first so it is ready to add at the end.`
        : "Prepare any fruit, topping, or mix-in before building the meal.",
      "Add the base ingredients to a bowl or pan, then add the remaining items one at a time so they are evenly spread.",
      "Serve as soon as the texture looks right and all ingredients are mixed or cooked through.",
    ];
  }

  return [
    `Prepare ${joinRecipeItems(ingredients.slice(0, Math.min(ingredients.length, 4)), "the main ingredients")} before turning on the heat.`,
    protein
      ? `Cook ${protein} over medium heat until it is fully cooked through and hot all the way to the center.`
      : "Cook the main part of the recipe first until it is hot and ready.",
    vegetables.length > 0
      ? `Add ${joinRecipeItems(vegetables, "the vegetables")} and cook until softened.${sauce.length > 0 ? ` Stir in ${joinRecipeItems(sauce, "the sauce ingredients")} last.` : ""}`
      : "Add any remaining ingredients and cook for 1 to 2 minutes so everything comes together.",
    "Plate the meal and serve while it is hot.",
  ];
}

function findPantryItemByKeywords(pantry: string[], keywords: string[]) {
  const normalizedKeywords = keywords.map((keyword) => keyword.toLowerCase());
  for (const pantryItem of pantry) {
    const normalizedPantry = pantryItem.toLowerCase();
    if (normalizedKeywords.some((keyword) => normalizedPantry.includes(keyword))) {
      return pantryItem;
    }
  }
  return null;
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
  const pantryTokens = tokenize(normalizedPantry);
  return pantryTokens.some((token) => ingredientTokens.has(token));
}

function analyzePantryCoverage(ingredients: string[], pantry: string[]) {
  const pantryUsed = new Set<string>();
  const missing: string[] = [];

  for (const ingredient of ingredients) {
    const match = pantry.find((pantryItem) => ingredientMatchesPantryItem(ingredient, pantryItem));
    if (match) {
      pantryUsed.add(match);
      continue;
    }
    missing.push(ingredient);
  }

  const pantryCoverage = ingredients.length === 0 ? 1 : round(pantryUsed.size / ingredients.length, 2);

  return {
    pantryCoverage,
    pantryUsed: Array.from(pantryUsed),
    missingPantryItems: missing.slice(0, 6),
  };
}

function replaceByPattern(ingredients: string[], pattern: RegExp, replacement: string) {
  return ingredients.map((ingredient) => (pattern.test(ingredient.toLowerCase()) ? replacement : ingredient));
}

function ensureIngredient(baseIngredients: string[], candidate: string | null) {
  if (!candidate) {
    return baseIngredients;
  }
  const exists = baseIngredients.some((ingredient) => ingredientMatchesPantryItem(ingredient, candidate));
  if (exists) {
    return baseIngredients;
  }
  return [...baseIngredients, candidate];
}

function buildBreakfastIdeas(summary: PantrySummary, preferences: MealIdeaPreferences): RecipeDraft[] {
  const drafts: RecipeDraft[] = [];
  const proteins = filterProteins(summary, preferences);
  const breakfastProteins = proteins.filter((protein) => isKeywordMatch(protein, ["egg", "eggs", "tofu", "yogurt", "cottage cheese", "protein powder"]));
  const vegetables = takeSome(summary.vegetables, 2);
  const fruits = takeSome(summary.fruits, 2);
  const carbs = takeSome(summary.carbs, 2);
  const dairy = takeSome(summary.dairy, 2);

  if (breakfastProteins.some((protein) => isKeywordMatch(protein, ["egg", "eggs", "tofu"]))) {
    for (const protein of breakfastProteins.filter((entry) => isKeywordMatch(entry, ["egg", "eggs", "tofu"])).slice(0, 2)) {
      const sideCarb = carbs.find((carb) => !isKeywordMatch(carb, ["rice", "pasta"])) ?? carbs[0];
      drafts.push({
        title: `${titleCaseWords(protein)} Scramble`,
        summary: `Uses ${protein}${vegetables[0] ? ` with ${vegetables[0]}` : ""} for a fast pantry breakfast.`,
        ingredients: [protein, ...vegetables, ...(sideCarb ? [sideCarb] : []), "salt", "pepper"],
        method: [
          `Cook ${vegetables.length > 0 ? vegetables.join(" and ") : "any vegetables"} in a pan until softened.`,
          `Add ${protein} and cook until set or heated through.`,
          sideCarb ? `Serve with ${sideCarb} on the side.` : "Serve hot.",
        ],
        tips: [
          "Add extra egg whites if you want more protein without much extra fat.",
          "Use frozen vegetables if they are what you have on hand.",
        ],
        tags: ["breakfast", "scramble", "fast", "high_protein"],
        estimatedMinutes: 12,
        mealType: "breakfast",
      });
    }
  }

  if ((dairy.length > 0 || breakfastProteins.some((protein) => isKeywordMatch(protein, ["protein powder"]))) && (fruits.length > 0 || carbs.some((carb) => isKeywordMatch(carb, ["oat"])))) {
    const dairyBase = dairy[0] ?? breakfastProteins.find((protein) => isKeywordMatch(protein, ["protein powder"])) ?? "greek yogurt";
    const oatBase = carbs.find((carb) => isKeywordMatch(carb, ["oat"])) ?? null;
    drafts.push({
      title: `${titleCaseWords(dairyBase)} Power Bowl`,
      summary: `A simple bowl built from ${dairyBase}${fruits[0] ? ` and ${fruits[0]}` : ""} with strong protein coverage.`,
      ingredients: [dairyBase, ...(oatBase ? [oatBase] : []), ...fruits, ...takeSome(summary.fats, 1)],
      method: [
        oatBase ? `Prep or cook ${oatBase} first if needed.` : "Prep your bowl base.",
        `Add ${dairyBase} to a bowl and top with ${fruits.length > 0 ? fruits.join(" and ") : "fruit"}.`,
        "Finish with any nuts, seeds, or peanut butter you have.",
      ],
      tips: [
        "This also works as overnight prep if you want breakfast ready ahead of time.",
        "Add cinnamon or honey if you want more flavor.",
      ],
      tags: ["breakfast", "bowl", "high_protein", "fast"],
      estimatedMinutes: oatBase ? 10 : 5,
      mealType: "breakfast",
    });
  }

  if (carbs.some((carb) => isKeywordMatch(carb, ["bread", "toast", "bagel", "tortilla", "wrap"])) && proteins.length > 0) {
    const bread = carbs.find((carb) => isKeywordMatch(carb, ["bread", "toast", "bagel", "tortilla", "wrap"]))!;
    const protein = proteins[0];
    drafts.push({
      title: `${titleCaseWords(protein)} Breakfast Wrap`,
      summary: `Turns ${protein} and ${bread} into a quick handheld breakfast.`,
      ingredients: [bread, protein, ...takeSome(summary.vegetables, 2), ...takeSome(summary.sauces, 1)],
      method: [
        `Cook or reheat ${protein}.`,
        `Warm ${bread} and fill with ${protein}${summary.vegetables[0] ? `, ${summary.vegetables[0]}` : ""}, and sauce.`,
        "Wrap tightly and eat warm.",
      ],
      tips: [
        "Great if you want breakfast on the move.",
        "Add cheese or yogurt if you want more calories and protein.",
      ],
      tags: ["breakfast", "wrap", "portable", "high_protein"],
      estimatedMinutes: 10,
      mealType: "breakfast",
    });
  }

  return drafts;
}

function buildBowlIdeas(summary: PantrySummary, preferences: MealIdeaPreferences): RecipeDraft[] {
  const drafts: RecipeDraft[] = [];
  const proteins = takeSome(filterProteins(summary, preferences), 3);
  const carbs = takeSome(summary.carbs.filter((carb) => !isKeywordMatch(carb, ["bread", "toast", "bagel"])), 3);
  const vegetables = takeSome(summary.vegetables, 3);

  for (const protein of proteins) {
    for (const carb of carbs.slice(0, 2)) {
      drafts.push({
        title: `${titleCaseWords(protein)} ${titleCaseWords(carb)} Bowl`,
        summary: `A flexible bowl built around ${protein} and ${carb}${vegetables[0] ? ` with ${vegetables[0]}` : ""}.`,
        ingredients: [protein, carb, ...vegetables.slice(0, 2), ...takeSome(summary.sauces, 1)],
        method: [
          `Cook or reheat ${protein} and ${carb}.`,
          `Prep ${vegetables.length > 0 ? vegetables.join(" and ") : "any vegetables"} while the base cooks.`,
          "Assemble into a bowl and finish with sauce or seasoning.",
        ],
        tips: [
          "This is one of the easiest ways to use leftovers without extra planning.",
          preferences.prioritizeHighProtein ? "Increase the protein portion first before adding more sauce or fats." : "Adjust portions to match your hunger.",
        ],
        tags: ["bowl", "high_protein", preferences.prioritizeFast ? "fast" : "balanced"],
        estimatedMinutes: preferences.prioritizeFast ? 15 : 22,
        mealType: preferences.mealType === "lunch" ? "lunch" : "dinner",
      });
    }
  }

  return drafts;
}

function buildStirFryIdeas(summary: PantrySummary, preferences: MealIdeaPreferences): RecipeDraft[] {
  const drafts: RecipeDraft[] = [];
  const proteins = takeSome(filterProteins(summary, preferences), 3);
  const carbs = takeSome(summary.carbs.filter((carb) => !isKeywordMatch(carb, ["oat", "bread", "bagel"])), 2);
  const vegetables = takeSome(summary.vegetables, 3);

  if (proteins.length === 0 || vegetables.length === 0) {
    return drafts;
  }

  for (const protein of proteins.slice(0, 2)) {
    drafts.push({
      title: `${titleCaseWords(protein)} Stir Fry`,
      summary: `A hot skillet meal that uses ${protein}${carbs[0] ? ` over ${carbs[0]}` : ""} and your current vegetables.`,
      ingredients: [protein, ...vegetables, ...(carbs[0] ? [carbs[0]] : []), ...takeSome(summary.sauces, 2)],
      method: [
        `Cook ${protein} in a hot pan first.`,
        `Add ${vegetables.join(", ")} and stir fry until tender-crisp.`,
        carbs[0] ? `Serve over ${carbs[0]} and finish with sauce.` : "Finish with sauce and serve hot.",
      ],
      tips: [
        "Frozen vegetables work well here and keep prep low.",
        "Use high heat and avoid overloading the pan if you want better texture.",
      ],
      tags: ["stir_fry", "high_protein", "dinner", "fast"],
      estimatedMinutes: preferences.prioritizeFast ? 15 : 20,
      mealType: "dinner",
    });
  }

  if (summary.carbs.some((carb) => isKeywordMatch(carb, ["rice"])) && proteins.some((protein) => isKeywordMatch(protein, ["egg", "eggs"]))) {
    const rice = summary.carbs.find((carb) => isKeywordMatch(carb, ["rice"]))!;
    const eggs = proteins.find((protein) => isKeywordMatch(protein, ["egg", "eggs"]))!;
    drafts.push({
      title: "Pantry Fried Rice",
      summary: `Uses ${rice}, ${eggs}, and leftover vegetables for a quick one-pan meal.`,
      ingredients: [rice, eggs, ...vegetables.slice(0, 2), ...takeSome(summary.sauces, 2)],
      method: [
        `Heat ${rice} in a pan and push it to the side.`,
        `Scramble ${eggs} in the same pan and fold in ${vegetables.slice(0, 2).join(" and ") || "vegetables"}.`,
        "Finish with sauce and serve.",
      ],
      tips: [
        "Cold leftover rice usually gives the best texture.",
        "Add extra protein like chicken or tofu if you want a bigger meal.",
      ],
      tags: ["stir_fry", "fried_rice", "cheap", "fast"],
      estimatedMinutes: 12,
      mealType: "lunch",
    });
  }

  return drafts;
}

function buildPastaIdeas(summary: PantrySummary, preferences: MealIdeaPreferences): RecipeDraft[] {
  const pasta = summary.carbs.find((carb) => isKeywordMatch(carb, ["pasta", "spaghetti", "macaroni", "noodle"]));
  const proteins = takeSome(filterProteins(summary, preferences), 2);
  if (!pasta || proteins.length === 0) {
    return [];
  }

  const vegetables = takeSome(summary.vegetables, 3);
  return proteins.map((protein) => ({
    title: `${titleCaseWords(protein)} Pasta Skillet`,
    summary: `Turns ${pasta} and ${protein} into a more varied skillet meal than another rice bowl.`,
    ingredients: [pasta, protein, ...vegetables, ...takeSome(summary.sauces, 2)],
    method: [
      `Cook ${pasta} until ready.`,
      `Cook ${protein} in a pan, then add ${vegetables.length > 0 ? vegetables.join(", ") : "vegetables"}.`,
      "Toss together with sauce and serve.",
    ],
    tips: [
      "Use tomato, yogurt, or olive oil as a simple pantry sauce base.",
      "Add cheese at the end if you want more calories and flavor.",
    ],
    tags: ["pasta", "dinner", preferences.prioritizeCheap ? "cheap" : "balanced"],
    estimatedMinutes: preferences.prioritizeFast ? 18 : 25,
    mealType: "dinner",
  }));
}

function buildWrapIdeas(summary: PantrySummary, preferences: MealIdeaPreferences): RecipeDraft[] {
  const wrapBase =
    summary.carbs.find((carb) => isKeywordMatch(carb, ["tortilla", "wrap"])) ??
    summary.breads[0] ??
    summary.carbs.find((carb) => isKeywordMatch(carb, ["bread", "toast", "bagel"]));
  const proteins = takeSome(filterProteins(summary, preferences), 3);
  if (!wrapBase || proteins.length === 0) {
    return [];
  }

  return proteins.slice(0, 2).map((protein) => ({
    title: `${titleCaseWords(protein)} ${isKeywordMatch(wrapBase, ["bread", "toast", "bagel"]) ? "Toastie" : "Wrap"}`,
    summary: `A portable option built from ${protein}, ${wrapBase}, and whatever fresh items you already have.`,
    ingredients: [wrapBase, protein, ...takeSome(summary.vegetables, 2), ...takeSome(summary.sauces, 2)],
    method: [
      `Warm ${wrapBase} if needed.`,
      `Fill it with ${protein}${summary.vegetables[0] ? ` and ${summary.vegetables[0]}` : ""}.`,
      "Finish with sauce, fold, and serve.",
    ],
    tips: [
      "Works well for lunch prep because it packs easily.",
      "If using bread, press it in a pan for a crisp finish.",
    ],
    tags: ["wrap", "portable", "fast", preferences.prioritizeCheap ? "cheap" : "balanced"],
    estimatedMinutes: 10,
    mealType: "lunch",
  }));
}

function buildPotatoIdeas(summary: PantrySummary, preferences: MealIdeaPreferences): RecipeDraft[] {
  const potato = summary.carbs.find((carb) => isKeywordMatch(carb, ["potato", "sweet potato"]));
  const proteins = takeSome(filterProteins(summary, preferences), 2);
  if (!potato || proteins.length === 0) {
    return [];
  }

  return proteins.map((protein) => ({
    title: `Loaded ${titleCaseWords(potato)} with ${titleCaseWords(protein)}`,
    summary: `A filling option that uses ${potato} as the base and ${protein} for staying power.`,
    ingredients: [potato, protein, ...takeSome(summary.vegetables, 2), ...takeSome(summary.dairy, 1)],
    method: [
      `Cook ${potato} until soft.`,
      `Heat ${protein} with ${takeSome(summary.vegetables, 2).join(" and ") || "vegetables"}.`,
      "Split the potato, fill it, and top with yogurt or cheese if you have it.",
    ],
    tips: [
      "Good for a satisfying meal when you want something warmer and more filling.",
      "Microwave first if you want to keep prep shorter.",
    ],
    tags: ["potato", "dinner", "comfort", preferences.prioritizeCheap ? "cheap" : "balanced"],
    estimatedMinutes: preferences.prioritizeFast ? 18 : 28,
    mealType: "dinner",
  }));
}

function buildBeanIdeas(summary: PantrySummary): RecipeDraft[] {
  const legumes = summary.proteins.filter((protein) => isKeywordMatch(protein, ["bean", "beans", "lentil", "lentils", "chickpea", "chickpeas"]));
  if (legumes.length === 0) {
    return [];
  }

  const carb = summary.carbs.find((item) => isKeywordMatch(item, ["rice", "quinoa", "potato"])) ?? null;
  return legumes.slice(0, 2).map((legume) => ({
    title: `${titleCaseWords(legume)} Skillet Bowl`,
    summary: `A budget-friendly pantry meal built around ${legume}${carb ? ` and ${carb}` : ""}.`,
    ingredients: [legume, ...(carb ? [carb] : []), ...takeSome(summary.vegetables, 3), ...takeSome(summary.sauces, 2)],
    method: [
      `Warm ${legume} with ${takeSome(summary.vegetables, 3).join(", ") || "vegetables"} in a pan.`,
      carb ? `Serve over ${carb}.` : "Season and serve hot.",
      "Finish with any sauce, yogurt, or olive oil you like.",
    ],
    tips: [
      "Excellent low-cost option when you need something filling from pantry staples.",
      "Add eggs or yogurt if you want the meal to feel more complete.",
    ],
    tags: ["budget", "cheap", "vegetarian", "bowl"],
    estimatedMinutes: 15,
    mealType: "lunch",
  }));
}

function buildSnackIdeas(summary: PantrySummary): RecipeDraft[] {
  const drafts: RecipeDraft[] = [];
  const dairy = summary.dairy[0];
  const fruit = summary.fruits[0];
  const proteinPowder = summary.proteins.find((protein) => isKeywordMatch(protein, ["protein powder", "whey"]));

  if (dairy && fruit) {
    drafts.push({
      title: `${titleCaseWords(dairy)} Snack Bowl`,
      summary: `A fast snack idea using ${dairy} and ${fruit}.`,
      ingredients: [dairy, fruit, ...takeSome(summary.fats, 1)],
      method: [
        `Add ${dairy} to a bowl.`,
        `Top with ${fruit}${summary.fats[0] ? ` and ${summary.fats[0]}` : ""}.`,
        "Serve immediately.",
      ],
      tips: [
        "This also works as a light breakfast on busy mornings.",
        "Use frozen fruit if that is what you currently have.",
      ],
      tags: ["snack", "fast", "high_protein"],
      estimatedMinutes: 5,
      mealType: "snack",
    });
  }

  if (proteinPowder && (summary.fruits.length > 0 || summary.dairy.length > 0)) {
    drafts.push({
      title: "Pantry Protein Shake",
      summary: `A quick shake using ${proteinPowder}${summary.fruits[0] ? ` and ${summary.fruits[0]}` : ""}.`,
      ingredients: [proteinPowder, ...(summary.dairy[0] ? [summary.dairy[0]] : ["water"]), ...takeSome(summary.fruits, 1)],
      method: [
        "Blend or shake the liquid with protein powder.",
        summary.fruits[0] ? `Add ${summary.fruits[0]} for a thicker shake.` : "Drink as-is or serve with fruit on the side.",
      ],
      tips: [
        "Useful when you need protein quickly and do not want to cook.",
        "Add oats if you want it to feel more like a meal.",
      ],
      tags: ["snack", "shake", "high_protein", "fast"],
      estimatedMinutes: 3,
      mealType: "snack",
    });
  }

  return drafts;
}

function buildSaladIdeas(summary: PantrySummary, preferences: MealIdeaPreferences): RecipeDraft[] {
  const proteins = takeSome(filterProteins(summary, preferences), 2);
  if (proteins.length === 0 || summary.vegetables.length === 0) {
    return [];
  }

  return proteins.map((protein) => ({
    title: `${titleCaseWords(protein)} Salad Bowl`,
    summary: `A lighter meal that still uses ${protein} and your existing vegetables.`,
    ingredients: [protein, ...takeSome(summary.vegetables, 3), ...takeSome(summary.fats, 1), ...takeSome(summary.sauces, 1)],
    method: [
      `Cook or reheat ${protein} if needed.`,
      `Chop ${takeSome(summary.vegetables, 3).join(", ")} and add to a bowl.`,
      "Top with protein, dressing, and any crunch you have.",
    ],
    tips: [
      "Add bread, rice, or potatoes if you want this to feel more filling.",
      "A yogurt-based dressing works well if you have yogurt in the fridge.",
    ],
    tags: ["salad", "lunch", preferences.prioritizeFast ? "fast" : "balanced"],
    estimatedMinutes: 12,
    mealType: "lunch",
  }));
}

function buildAllDrafts(summary: PantrySummary, preferences: MealIdeaPreferences) {
  return dedupeRecipeDrafts([
    ...buildBreakfastIdeas(summary, preferences),
    ...buildBowlIdeas(summary, preferences),
    ...buildStirFryIdeas(summary, preferences),
    ...buildPastaIdeas(summary, preferences),
    ...buildWrapIdeas(summary, preferences),
    ...buildPotatoIdeas(summary, preferences),
    ...buildBeanIdeas(summary),
    ...buildSnackIdeas(summary),
    ...buildSaladIdeas(summary, preferences),
  ]);
}

function scoreRecipe(recipe: MealRecipe, preferences: MealIdeaPreferences) {
  let score = recipe.pantryCoverage * 100 + recipe.pantryUsed.length * 3;

  if (preferences.mealType !== "any") {
    score += recipe.mealType === preferences.mealType ? 18 : -10;
  }
  if (preferences.prioritizeFast) {
    score += Math.max(0, 25 - recipe.estimatedMinutes);
  }
  if (preferences.maxMinutes !== null) {
    score += recipe.estimatedMinutes <= preferences.maxMinutes ? 20 : -18;
  }
  if (preferences.prioritizeHighProtein && recipe.tags.includes("high_protein")) {
    score += 16;
  }
  if (preferences.prioritizeCheap && (recipe.tags.includes("cheap") || recipe.tags.includes("budget"))) {
    score += 12;
  }
  if (preferences.vegetarian && recipe.tags.includes("vegetarian")) {
    score += 12;
  }
  if (preferences.styles.length > 0 && recipe.tags.some((tag) => preferences.styles.includes(tag))) {
    score += 14;
  }

  return score;
}

function buildShoppingGaps(summary: PantrySummary) {
  const gaps: string[] = [];

  if (summary.proteins.length === 0) {
    gaps.push("Add one protein anchor such as eggs, chicken, tofu, Greek yogurt, tuna, or beans.");
  }
  if (summary.carbs.length === 0) {
    gaps.push("Add one easy carb like rice, pasta, oats, potatoes, or wraps.");
  }
  if (summary.vegetables.length === 0) {
    gaps.push("Add at least one versatile vegetable like spinach, broccoli, peppers, or frozen veg.");
  }
  if (summary.fruits.length === 0) {
    gaps.push("Add a fruit option for breakfasts and quick snacks.");
  }

  return gaps;
}

export function buildPantryMealIdeas(pantryItems: PantryLike[], goal: string, query = ""): PantryMealIdeas {
  const pantry = dedupeStrings(pantryItems.map((item) => item.name.toLowerCase()));
  const pantrySummary = summarizePantry(pantryItems);
  const preferences = parseMealIdeaPreferences(query || goal.toLowerCase());

  if (pantry.length === 0) {
    return {
      query,
      note: "Add groceries to your pantry first. Then this helper can suggest meals from what you already have.",
      pantrySummary,
      suggestions: [],
      shoppingListGaps: buildShoppingGaps(pantrySummary),
    };
  }

  const suggestions = buildAllDrafts(pantrySummary, preferences)
    .map((draft, index) => createRecipeFromDraft(draft, pantry, index + 1))
    .sort((a, b) => scoreRecipe(b, preferences) - scoreRecipe(a, preferences))
    .slice(0, 8);

  const note =
    query.trim().length > 0
      ? `Showing pantry-based ideas tuned for "${query.trim()}".`
      : "Showing pantry-based meal ideas. Add a query like high protein dinner, fast lunch, or cheap breakfast to steer the suggestions.";

  return {
    query,
    note,
    pantrySummary,
    suggestions,
    shoppingListGaps: buildShoppingGaps(pantrySummary),
  };
}

function buildCheaperVariant(recipe: MealRecipe, pantry: string[]): MealVariant {
  let ingredients = [...recipe.ingredients];
  const cheaperProtein = findPantryItemByKeywords(pantry, ["eggs", "tuna", "beans", "lentils", "tofu", "chicken"]);
  const cheaperCarb = findPantryItemByKeywords(pantry, ["rice", "oats", "potato", "pasta", "beans"]);
  const cheaperVeg = findPantryItemByKeywords(pantry, ["frozen", "spinach", "broccoli", "pepper", "vegetable"]);

  if (cheaperProtein) {
    ingredients = replaceByPattern(ingredients, /\bsalmon\b|\bsteak\b|\bbeef\b|\bturkey\b/, cheaperProtein);
  }
  if (cheaperCarb) {
    ingredients = replaceByPattern(ingredients, /\bquinoa\b|\bnoodles\b/, cheaperCarb);
  }
  if (cheaperVeg) {
    ingredients = replaceByPattern(ingredients, /\bmixed vegetables\b|\bvegetables\b/, cheaperVeg);
  }

  ingredients = ensureIngredient(ingredients, cheaperCarb ? `${cheaperCarb} (pantry staple)` : null);
  ingredients = dedupeStrings(ingredients);

  const coverage = analyzePantryCoverage(ingredients, pantry);
  const pantryBoost = coverage.pantryUsed.length > 0 ? coverage.pantryUsed.join(", ") : "available staples";

  return {
    id: "cheaper",
    title: "Lower Cost Variant",
    summary: `Leans on pantry staples (${pantryBoost}) to reduce grocery spend.`,
    pantryCoverage: coverage.pantryCoverage,
    pantryUsed: coverage.pantryUsed,
    missingPantryItems: coverage.missingPantryItems,
    ingredients,
    method: [
      ...recipe.method,
      "Batch-cook the cheapest pantry staples first and reuse across multiple meals.",
    ],
    tips: [
      "Use pantry proteins and carbs first before buying specialty items.",
      "Cook extra portions and reuse leftovers for lunch.",
    ],
  };
}

function buildHigherProteinVariant(recipe: MealRecipe, pantry: string[]): MealVariant {
  const proteinBooster =
    findPantryItemByKeywords(pantry, ["protein powder", "greek yogurt", "cottage cheese", "chicken", "tuna"]) ??
    findPantryItemByKeywords(pantry, ["eggs", "beans", "lentils", "tofu"]);

  let ingredients = [...recipe.ingredients];
  ingredients = ensureIngredient(
    ingredients,
    proteinBooster
      ? `${proteinBooster} (extra protein booster)`
      : "1 extra lean protein serving (add to pantry if possible)",
  );
  ingredients = dedupeStrings(ingredients);

  const coverage = analyzePantryCoverage(ingredients, pantry);

  return {
    id: "higher_protein",
    title: "Higher Protein Variant",
    summary: proteinBooster
      ? `Uses ${proteinBooster} from your groceries to boost protein density.`
      : "Adds an extra protein serving to improve protein target adherence.",
    pantryCoverage: coverage.pantryCoverage,
    pantryUsed: coverage.pantryUsed,
    missingPantryItems: coverage.missingPantryItems,
    ingredients,
    method: [
      ...recipe.method,
      "Add the protein booster at the end and adjust seasoning as needed.",
    ],
    tips: [
      "Aim for 30-50g protein in this meal depending on your daily target.",
      "If appetite is low, use a liquid protein option to keep prep simple.",
    ],
  };
}

function buildFasterPrepVariant(recipe: MealRecipe, pantry: string[]): MealVariant {
  const quickCarb = findPantryItemByKeywords(pantry, ["microwave rice", "pre cooked rice", "rice"]);
  const quickProtein = findPantryItemByKeywords(pantry, ["canned tuna", "rotisserie chicken", "eggs", "greek yogurt"]);
  const quickVeg = findPantryItemByKeywords(pantry, ["frozen vegetables", "bagged salad", "spinach"]);

  let ingredients = [...recipe.ingredients];
  if (quickCarb) {
    ingredients = replaceByPattern(ingredients, /\bcooked rice\b|\brace\b|\boats\b/, quickCarb);
  }
  if (quickProtein) {
    ingredients = replaceByPattern(ingredients, /\bchicken breast\b|\bsalmon\b|\blean protein\b/, quickProtein);
  }
  if (quickVeg) {
    ingredients = replaceByPattern(ingredients, /\bmixed vegetables\b|\bvegetables\b/, quickVeg);
  }

  ingredients = dedupeStrings(ingredients);
  const coverage = analyzePantryCoverage(ingredients, pantry);

  return {
    id: "faster_prep",
    title: "Faster Prep Variant",
    summary: "Uses quicker grocery options from your pantry to keep this meal around 10-15 minutes.",
    pantryCoverage: coverage.pantryCoverage,
    pantryUsed: coverage.pantryUsed,
    missingPantryItems: coverage.missingPantryItems,
    ingredients,
    method: [
      "Prep all pantry ingredients first and use ready-to-cook options when available.",
      "Cook or reheat protein and carbs in parallel.",
      "Assemble, season, and serve immediately.",
    ],
    tips: [
      "Keep one quick protein + one quick carb stocked for busy days.",
      "Pre-chopped or frozen vegetables cut prep time significantly.",
    ],
  };
}

export function generateMealVariants(recipe: MealRecipe, pantryItems: PantryLike[]): MealVariant[] {
  const pantry = dedupeStrings(pantryItems.map((item) => item.name.toLowerCase()));
  return [
    buildCheaperVariant(recipe, pantry),
    buildHigherProteinVariant(recipe, pantry),
    buildFasterPrepVariant(recipe, pantry),
  ];
}
