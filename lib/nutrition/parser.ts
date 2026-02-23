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
  ingredients: string[];
  method: string[];
  tips: string[];
};

export type WeeklyMealPlanDay = {
  day: string;
  meals: {
    breakfast: { name: string; recipeKey: string };
    lunch: { name: string; recipeKey: string };
    dinner: { name: string; recipeKey: string };
    snack: { name: string; recipeKey: string };
  };
};

export type PantryMealPlan = {
  weeklyPlan: WeeklyMealPlanDay[];
  shoppingListGaps: string[];
  recipes: MealRecipe[];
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

const RECIPE_CATALOG: Record<string, Omit<MealRecipe, "key">> = {
  "egg-scramble-oats": {
    title: "Egg Scramble with Oats",
    ingredients: [
      "3 eggs",
      "1 cup mixed vegetables (spinach, onion, peppers)",
      "1 tsp olive oil",
      "1/2 cup oats",
      "Water or milk for oats",
      "Salt, pepper, chili flakes",
    ],
    method: [
      "Cook oats with water or milk until soft (about 5 minutes).",
      "Heat oil in a pan, saute vegetables 2-3 minutes.",
      "Whisk eggs, pour into pan, and scramble until cooked through.",
      "Serve scramble with oats on the side.",
    ],
    tips: [
      "Add extra egg whites for more protein without much fat.",
      "Use frozen vegetables for faster prep.",
    ],
  },
  "oatmeal-yogurt": {
    title: "Oatmeal with Yogurt",
    ingredients: [
      "1/2 cup oats",
      "3/4 cup Greek yogurt",
      "1 banana or berries",
      "1 tbsp nuts or seeds",
      "Cinnamon",
    ],
    method: [
      "Cook oats and let them cool slightly.",
      "Top with yogurt, fruit, and nuts/seeds.",
      "Finish with cinnamon.",
    ],
    tips: ["Overnight oats version saves morning time.", "Pick unsweetened yogurt to control calories."],
  },
  "greek-yogurt-bowl": {
    title: "Greek Yogurt Bowl",
    ingredients: [
      "1 cup Greek yogurt",
      "1 serving fruit",
      "1 tbsp peanut butter or nuts",
      "Optional: honey",
    ],
    method: [
      "Add yogurt to a bowl.",
      "Top with fruit and peanut butter or nuts.",
      "Mix and serve.",
    ],
    tips: ["High-protein and quick when time is limited."],
  },
  "chicken-rice-bowl": {
    title: "Chicken Rice Bowl",
    ingredients: [
      "150-200g chicken breast",
      "1 cup cooked rice",
      "1-2 cups vegetables",
      "1 tsp oil",
      "Salt, pepper, garlic powder",
    ],
    method: [
      "Season chicken and cook in a pan until done.",
      "Steam or stir-fry vegetables.",
      "Serve chicken and vegetables over rice.",
    ],
    tips: ["Batch cook chicken and rice for 2-3 days.", "Swap rice for potatoes if preferred."],
  },
  "tuna-rice-bowl": {
    title: "Tuna Rice Bowl",
    ingredients: ["1 can tuna", "1 cup cooked rice", "1 cup chopped vegetables", "Lemon juice", "Salt and pepper"],
    method: [
      "Drain tuna and season with lemon, salt, and pepper.",
      "Warm rice and prep vegetables.",
      "Combine all in a bowl.",
    ],
    tips: ["Add a little yogurt or light mayo for texture."],
  },
  "salmon-rice-veggies": {
    title: "Salmon with Rice and Veggies",
    ingredients: ["150-200g salmon", "1 cup cooked rice", "1-2 cups vegetables", "Salt, pepper, lemon"],
    method: [
      "Bake or pan-cook salmon until flaky.",
      "Cook vegetables until tender-crisp.",
      "Serve salmon with rice and vegetables.",
    ],
    tips: ["Use frozen salmon fillets for convenience.", "Avoid overcooking salmon to keep texture."],
  },
  "lean-protein-stir-fry": {
    title: "Lean Protein Stir Fry",
    ingredients: ["150-200g lean protein (chicken/turkey/beef)", "2 cups mixed vegetables", "1 cup carb source", "Soy sauce"],
    method: [
      "Cook protein in a hot pan.",
      "Add vegetables and stir-fry 4-6 minutes.",
      "Serve with rice or noodles.",
    ],
    tips: ["Use low-sodium sauce when possible.", "Add ginger/garlic for more flavor without extra calories."],
  },
  "peanut-butter-banana": {
    title: "Peanut Butter and Banana Snack",
    ingredients: ["1 banana", "1 tbsp peanut butter"],
    method: ["Slice banana.", "Spread or dip with peanut butter."],
    tips: ["Great pre- or post-workout for quick energy."],
  },
  "protein-shake-fruit": {
    title: "Protein Shake with Fruit",
    ingredients: ["1 scoop protein powder", "Water or milk", "1 serving fruit"],
    method: ["Blend protein powder with water or milk.", "Eat fruit on the side or blend together."],
    tips: ["Easy way to hit protein targets when appetite is low."],
  },
};

function getRecipe(key: string): MealRecipe {
  const recipe = RECIPE_CATALOG[key];
  if (recipe) {
    return { key, ...recipe };
  }
  return {
    key,
    title: key.replaceAll("-", " "),
    ingredients: ["Adjust to available ingredients."],
    method: ["Cook with a simple method that fits your available equipment."],
    tips: ["Keep portions aligned with your calorie target."],
  };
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

export function buildPantryMealPlan(pantryItems: PantryLike[], goal: string): PantryMealPlan {
  const pantry = pantryItems.map((item) => item.name.toLowerCase());
  const contains = (term: string) => pantry.some((item) => item.includes(term));

  const breakfastKey = contains("egg")
    ? "egg-scramble-oats"
    : contains("oat")
      ? "oatmeal-yogurt"
      : "greek-yogurt-bowl";
  const lunchKey = contains("chicken") ? "chicken-rice-bowl" : "tuna-rice-bowl";
  const dinnerKey = contains("salmon") ? "salmon-rice-veggies" : "lean-protein-stir-fry";
  const snackKey = goal === "BULK" ? "peanut-butter-banana" : "protein-shake-fruit";

  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const weeklyPlan: WeeklyMealPlanDay[] = days.map((day) => ({
    day,
    meals: {
      breakfast: { name: getRecipe(breakfastKey).title, recipeKey: breakfastKey },
      lunch: { name: getRecipe(lunchKey).title, recipeKey: lunchKey },
      dinner: { name: getRecipe(dinnerKey).title, recipeKey: dinnerKey },
      snack: { name: getRecipe(snackKey).title, recipeKey: snackKey },
    },
  }));

  const recipes = [breakfastKey, lunchKey, dinnerKey, snackKey].map((key) => getRecipe(key));

  const shoppingListGaps = [];
  if (!contains("chicken") && !contains("salmon") && !contains("beef") && !contains("tuna")) {
    shoppingListGaps.push("Lean protein source (chicken/salmon/beef/tuna)");
  }
  if (!contains("rice") && !contains("oat") && !contains("potato")) {
    shoppingListGaps.push("Complex carb source (rice/oats/potatoes)");
  }
  if (!contains("fruit") && !contains("banana") && !contains("berries")) {
    shoppingListGaps.push("Fruit for snacks and micronutrients");
  }
  if (!contains("vegetable") && !contains("spinach") && !contains("broccoli") && !contains("pepper")) {
    shoppingListGaps.push("Vegetables (broccoli/spinach/peppers)");
  }

  return {
    weeklyPlan,
    shoppingListGaps,
    recipes,
  };
}
