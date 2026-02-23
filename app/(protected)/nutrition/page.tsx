import Link from "next/link";
import { Prisma } from "@prisma/client";
import { addDays, startOfDay } from "date-fns";
import { revalidatePath } from "next/cache";
import { Card } from "@/components/Card";
import { agentOrchestrator } from "@/lib/agents/orchestrator";
import { requireUser } from "@/lib/auth";
import { generateMealVariants } from "@/lib/nutrition/parser";
import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/utils";

function parsePantryNames(raw: string) {
  return raw
    .split(/,|\n/)
    .map((value) => value.trim())
    .filter(Boolean);
}

async function addPantryNames(userId: string, rawNames: string, quantity?: string | null) {
  const names = parsePantryNames(rawNames);
  if (names.length === 0) {
    return;
  }

  const existing = await prisma.pantryItem.findMany({
    where: { userId },
    select: { name: true },
  });
  const existingSet = new Set(existing.map((item) => item.name.trim().toLowerCase()));
  const uniqueNames = Array.from(new Set(names.map((name) => name.trim())));
  const toCreate = uniqueNames.filter((name) => !existingSet.has(name.toLowerCase()));

  for (const name of toCreate) {
    await prisma.pantryItem.create({
      data: {
        userId,
        name,
        quantity: toCreate.length === 1 ? quantity ?? null : null,
      },
    });
  }
}

async function logMealAction(formData: FormData) {
  "use server";
  const user = await requireUser();
  const rawText = String(formData.get("mealText") ?? "").trim();
  if (!rawText) {
    return;
  }

  const result = await agentOrchestrator.runNutrition(user.id, rawText);
  if (!result.mealLog) {
    return;
  }

  await prisma.nutritionLog.create({
    data: {
      userId: user.id,
      rawText,
      calories: result.mealLog.calories,
      proteinG: result.mealLog.proteinG,
      carbsG: result.mealLog.carbsG,
      fatG: result.mealLog.fatG,
      confidence: result.mealLog.confidence,
      parsedItems: result.mealLog.parsedItems as Prisma.InputJsonValue,
    },
  });

  revalidatePath("/nutrition");
  revalidatePath("/progress");
}

async function addPantryItemAction(formData: FormData) {
  "use server";
  const user = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  const quantity = String(formData.get("quantity") ?? "").trim();
  if (!name) {
    return;
  }
  await addPantryNames(user.id, name, quantity || null);
  revalidatePath("/nutrition");
}

async function quickAddPantryAction(formData: FormData) {
  "use server";
  const user = await requireUser();
  const rawNames = String(formData.get("bulkNames") ?? "").trim();
  if (!rawNames) {
    return;
  }
  await addPantryNames(user.id, rawNames, null);
  revalidatePath("/nutrition");
}

async function removePantryItemAction(formData: FormData) {
  "use server";
  const user = await requireUser();
  const pantryItemId = String(formData.get("pantryItemId") ?? "").trim();
  if (!pantryItemId) {
    return;
  }
  await prisma.pantryItem.deleteMany({
    where: { id: pantryItemId, userId: user.id },
  });
  revalidatePath("/nutrition");
}

async function clearPantryAction() {
  "use server";
  const user = await requireUser();
  await prisma.pantryItem.deleteMany({
    where: { userId: user.id },
  });
  revalidatePath("/nutrition");
}

async function removeMealAction(formData: FormData) {
  "use server";
  const user = await requireUser();
  const mealId = String(formData.get("mealId") ?? "").trim();
  if (!mealId) {
    return;
  }

  await prisma.nutritionLog.deleteMany({
    where: {
      id: mealId,
      userId: user.id,
    },
  });

  revalidatePath("/nutrition");
  revalidatePath("/progress");
}

async function clearTodayMealsAction() {
  "use server";
  const user = await requireUser();
  const dayStart = startOfDay(new Date());
  const dayEnd = addDays(dayStart, 1);

  await prisma.nutritionLog.deleteMany({
    where: {
      userId: user.id,
      loggedAt: {
        gte: dayStart,
        lt: dayEnd,
      },
    },
  });

  revalidatePath("/nutrition");
  revalidatePath("/progress");
}

export default async function NutritionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const tabParam = typeof params.tab === "string" ? params.tab.toLowerCase() : "";
  const activeTab = tabParam === "meal" ? "meal" : "calorie";
  const selectedRecipeKey = typeof params.recipe === "string" ? params.recipe : "";
  const selectedVariantId = typeof params.variant === "string" ? params.variant : "";

  const [pantryItems, logs, nutritionSnapshot] = await Promise.all([
    prisma.pantryItem.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    }),
    prisma.nutritionLog.findMany({
      where: { userId: user.id },
      orderBy: { loggedAt: "desc" },
      take: 30,
    }),
    agentOrchestrator.runNutrition(user.id),
  ]);

  const todayTotals = logs
    .filter((log) => {
      const day = new Date(log.loggedAt);
      const now = new Date();
      return day.toDateString() === now.toDateString();
    })
    .reduce(
      (acc, log) => {
        acc.calories += log.calories;
        acc.protein += log.proteinG;
        return acc;
      },
      { calories: 0, protein: 0 },
    );

  const selectedRecipe =
    nutritionSnapshot.mealPlan?.recipes.find((recipe) => recipe.key === selectedRecipeKey) ??
    nutritionSnapshot.mealPlan?.recipes[0] ??
    null;
  const mealVariants = selectedRecipe ? generateMealVariants(selectedRecipe, pantryItems) : [];
  const selectedVariant =
    mealVariants.find((variant) => variant.id === selectedVariantId) ?? mealVariants[0] ?? null;

  const mealTabHref =
    selectedRecipeKey && selectedVariant
      ? `/nutrition?tab=meal&recipe=${selectedRecipeKey}&variant=${selectedVariant.id}`
      : selectedRecipeKey
        ? `/nutrition?tab=meal&recipe=${selectedRecipeKey}`
        : "/nutrition?tab=meal";
  const calorieTabHref = "/nutrition?tab=calorie";

  return (
    <main className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        <Link
          href={calorieTabHref}
          prefetch={false}
          className={`rounded-xl border px-5 py-4 text-center text-lg font-semibold transition-colors ${
            activeTab === "calorie"
              ? "border-teal-400 bg-teal-600 text-slate-950 shadow-[0_12px_30px_rgba(13,148,136,0.35)]"
              : "border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200"
          }`}
        >
          Calorie Prepping
        </Link>
        <Link
          href={mealTabHref}
          prefetch={false}
          className={`rounded-xl border px-5 py-4 text-center text-lg font-semibold transition-colors ${
            activeTab === "meal"
              ? "border-teal-400 bg-teal-600 text-slate-950 shadow-[0_12px_30px_rgba(13,148,136,0.35)]"
              : "border-slate-300 bg-slate-100 text-slate-800 hover:bg-slate-200"
          }`}
        >
          Meal Prepping
        </Link>
      </div>

      {activeTab === "calorie" ? (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="Daily Calorie Target">
              <p className="text-2xl font-semibold">{nutritionSnapshot.caloriesTarget} kcal</p>
              <p className="text-xs text-slate-600">
                Mifflin-St Jeor + activity multiplier + goal adjustment. Overridable in User Profile.
              </p>
            </Card>
            <Card title="Today Intake">
              <p className="text-2xl font-semibold">{todayTotals.calories} kcal</p>
              <p className="text-xs text-slate-600">Protein {todayTotals.protein.toFixed(1)} g</p>
            </Card>
            <Card title="Protein Adherence">
              <p className="text-2xl font-semibold">
                {Math.min(100, (todayTotals.protein / Math.max(1, user.heightCm ? user.heightCm * 0.9 : 140)) * 100).toFixed(0)}%
              </p>
              <p className="text-xs text-slate-600">Quick heuristic target based on profile.</p>
            </Card>
          </div>

          <Card title="Log a Meal">
            <form action={logMealAction} className="space-y-2">
              <textarea
                name="mealText"
                rows={3}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                placeholder='Example: "2 eggs and oatmeal, 1 banana, protein shake"'
                required
              />
              <button type="submit" className="rounded-md bg-slate-900 px-3 py-2 text-sm text-white">
                Log Meal
              </button>
            </form>
            <form action={clearTodayMealsAction} className="mt-2">
              <button type="submit" className="rounded-md border border-slate-300 px-3 py-2 text-xs text-slate-700">
                Clear Today&apos;s Meals
              </button>
            </form>
            <div className="mt-4 space-y-2">
              {logs.slice(0, 8).length > 0 ? (
                logs.slice(0, 8).map((log) => (
                  <div key={log.id} className="rounded-md border border-slate-200 p-2 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium">{log.rawText}</p>
                        <p className="text-xs text-slate-600">
                          {formatDate(log.loggedAt)} | {log.calories} kcal | Protein {log.proteinG.toFixed(1)}g | Carbs{" "}
                          {log.carbsG.toFixed(1)}g | Fat {log.fatG.toFixed(1)}g | Confidence {Math.round(log.confidence * 100)}%
                        </p>
                      </div>
                      <form action={removeMealAction}>
                        <input type="hidden" name="mealId" value={log.id} />
                        <button type="submit" className="rounded-md border border-red-200 px-2 py-1 text-xs text-red-700">
                          Remove
                        </button>
                      </form>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-sm text-slate-600">No meals logged yet. Add your first meal above.</p>
              )}
            </div>
          </Card>
        </>
      ) : (
        <>
          <Card title="Pantry List (Easy Add/Clear)">
            <form action={quickAddPantryAction} className="mb-2 space-y-2">
              <textarea
                name="bulkNames"
                rows={2}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                placeholder="Quick add: eggs, chicken, rice, spinach"
                required
              />
              <button type="submit" className="rounded-md bg-teal-700 px-3 py-2 text-sm text-white">
                Quick Add Items
              </button>
            </form>

            <form action={addPantryItemAction} className="mb-3 grid grid-cols-2 gap-2">
              <input
                name="name"
                placeholder="Single pantry item"
                className="rounded-md border border-slate-300 px-3 py-2 text-sm"
                required
              />
              <input
                name="quantity"
                placeholder="Quantity (optional)"
                className="rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
              <button type="submit" className="col-span-2 rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700">
                Add Single Item
              </button>
            </form>

            <form action={clearPantryAction} className="mb-3">
              <button type="submit" className="rounded-md border border-red-200 px-3 py-2 text-xs text-red-700">
                Clear Entire Pantry
              </button>
            </form>

            <div className="max-h-48 overflow-auto rounded-md border border-slate-200">
              {pantryItems.length > 0 ? (
                <ul className="divide-y divide-slate-200">
                  {pantryItems.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                      <span className="text-slate-800">
                        {item.name}
                        {item.quantity ? <span className="text-slate-600"> ({item.quantity})</span> : null}
                      </span>
                      <form action={removePantryItemAction}>
                        <input type="hidden" name="pantryItemId" value={item.id} />
                        <button type="submit" className="rounded-md border border-red-200 px-2 py-1 text-xs text-red-700">
                          Remove
                        </button>
                      </form>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-3 py-2 text-sm text-slate-600">No pantry items yet.</p>
              )}
            </div>
          </Card>

          <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
            <Card
              title="Weekly Meal Plan (Click Any Meal)"
              subtitle="Pantry-first suggestions. Click a meal to open full recipe details."
            >
              <div className="space-y-2">
                {nutritionSnapshot.mealPlan?.weeklyPlan.map((dayPlan) => (
                  <div key={dayPlan.day} className="rounded-md border border-slate-300 bg-slate-50 p-2 text-xs text-slate-900">
                    <p className="mb-1 font-semibold text-slate-900">{dayPlan.day}</p>
                    <div className="grid gap-1 md:grid-cols-2">
                      <p>
                        Breakfast:{" "}
                        <Link
                          href={`/nutrition?tab=meal&recipe=${dayPlan.meals.breakfast.recipeKey}`}
                          prefetch={false}
                          className="font-medium text-teal-800 underline"
                        >
                          {dayPlan.meals.breakfast.name}
                        </Link>
                      </p>
                      <p>
                        Lunch:{" "}
                        <Link
                          href={`/nutrition?tab=meal&recipe=${dayPlan.meals.lunch.recipeKey}`}
                          prefetch={false}
                          className="font-medium text-teal-800 underline"
                        >
                          {dayPlan.meals.lunch.name}
                        </Link>
                      </p>
                      <p>
                        Dinner:{" "}
                        <Link
                          href={`/nutrition?tab=meal&recipe=${dayPlan.meals.dinner.recipeKey}`}
                          prefetch={false}
                          className="font-medium text-teal-800 underline"
                        >
                          {dayPlan.meals.dinner.name}
                        </Link>
                      </p>
                      <p>
                        Snack:{" "}
                        <Link
                          href={`/nutrition?tab=meal&recipe=${dayPlan.meals.snack.recipeKey}`}
                          prefetch={false}
                          className="font-medium text-teal-800 underline"
                        >
                          {dayPlan.meals.snack.name}
                        </Link>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Shopping Gaps</p>
                <ul className="mt-1 space-y-1 text-sm text-slate-700">
                  {nutritionSnapshot.mealPlan?.shoppingListGaps.map((gap) => <li key={gap}>- {gap}</li>)}
                  {nutritionSnapshot.mealPlan && nutritionSnapshot.mealPlan.shoppingListGaps.length === 0 ? (
                    <li>- No major gaps detected.</li>
                  ) : null}
                </ul>
              </div>
            </Card>

            <Card title="Selected Recipe">
              {selectedRecipe ? (
                <div className="space-y-3 text-sm">
                  <div>
                    <p className="text-base font-semibold text-slate-900">{selectedRecipe.title}</p>
                    <p className="text-xs text-slate-600">Weekly plan item with pantry-aware variants.</p>
                  </div>
                  {mealVariants.length > 0 ? (
                    <div className="rounded-md border border-slate-200 bg-slate-50 p-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                        Meal Variants from Your Pantry
                      </p>
                      <div className="mt-2 grid gap-2 md:grid-cols-3">
                        {mealVariants.map((variant) => (
                          <Link
                            key={variant.id}
                            href={`/nutrition?tab=meal&recipe=${selectedRecipe.key}&variant=${variant.id}`}
                            prefetch={false}
                            className={`rounded-md border px-2 py-2 text-xs transition-colors ${
                              selectedVariant?.id === variant.id
                                ? "border-teal-300 bg-teal-100 text-slate-900"
                                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                            }`}
                          >
                            <p className="font-semibold">{variant.title}</p>
                            <p className="mt-1 text-[11px] text-slate-700">
                              Pantry fit {Math.round(variant.pantryCoverage * 100)}%
                            </p>
                          </Link>
                        ))}
                      </div>
                      {selectedVariant ? (
                        <div className="mt-3 rounded-md border border-slate-200 bg-white p-2">
                          <p className="text-xs text-slate-700">{selectedVariant.summary}</p>
                          <div className="mt-1 grid gap-2 md:grid-cols-2">
                            <div>
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                                Pantry used
                              </p>
                              <ul className="list-disc pl-4 text-xs text-slate-700">
                                {selectedVariant.pantryUsed.length > 0 ? (
                                  selectedVariant.pantryUsed.map((item) => <li key={item}>{item}</li>)
                                ) : (
                                  <li>No direct pantry matches found yet.</li>
                                )}
                              </ul>
                            </div>
                            <div>
                              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                                Missing items
                              </p>
                              <ul className="list-disc pl-4 text-xs text-slate-700">
                                {selectedVariant.missingPantryItems.length > 0 ? (
                                  selectedVariant.missingPantryItems.map((item) => <li key={item}>{item}</li>)
                                ) : (
                                  <li>No important missing items.</li>
                                )}
                              </ul>
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                  <div>
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-600">Ingredients</p>
                    <ul className="list-disc space-y-1 pl-5 text-slate-800">
                      {(selectedVariant?.ingredients ?? selectedRecipe.ingredients).map((ingredient) => (
                        <li key={ingredient}>{ingredient}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-600">Cooking Method</p>
                    <ol className="list-decimal space-y-1 pl-5 text-slate-800">
                      {(selectedVariant?.method ?? selectedRecipe.method).map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ol>
                  </div>
                  <div>
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-600">Tips</p>
                    <ul className="list-disc space-y-1 pl-5 text-slate-800">
                      {(selectedVariant?.tips ?? selectedRecipe.tips).map((tip) => (
                        <li key={tip}>{tip}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-600">
                  Click a meal from the weekly plan to view a recipe with ingredients, method, and tips.
                </p>
              )}
            </Card>
          </div>
        </>
      )}
    </main>
  );
}
