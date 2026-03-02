import Link from "next/link";
import { Prisma } from "@prisma/client";
import { addDays, startOfDay } from "date-fns";
import { revalidatePath } from "next/cache";
import { Card } from "@/components/Card";
import { agentOrchestrator } from "@/lib/agents/orchestrator";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/utils";

type LoggedMealMetadata = {
  mode: "ai" | "deterministic";
  providerLabel: string;
  note?: string;
  assumptions: string[];
};

function parsePantryNames(raw: string) {
  return raw
    .split(/,|\n/)
    .map((value) => value.trim())
    .filter(Boolean);
}

function parseLoggedMealMetadata(parsedItems: Prisma.JsonValue | null): LoggedMealMetadata {
  if (!parsedItems || typeof parsedItems !== "object" || Array.isArray(parsedItems)) {
    return {
      mode: "deterministic",
      providerLabel: "Local rules",
      assumptions: [],
    };
  }

  const mode = parsedItems.mode === "ai" ? "ai" : "deterministic";
  const providerLabel =
    typeof parsedItems.providerLabel === "string" && parsedItems.providerLabel.trim()
      ? parsedItems.providerLabel
      : "Local rules";
  const note = typeof parsedItems.note === "string" && parsedItems.note.trim() ? parsedItems.note.trim() : undefined;
  const assumptions = Array.isArray(parsedItems.assumptions)
    ? parsedItems.assumptions.map((item) => String(item).trim()).filter(Boolean)
    : [];

  return {
    mode,
    providerLabel,
    note,
    assumptions,
  };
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
      parsedItems: {
        items: result.mealLog.parsedItems,
        mode: result.mealLog.estimationMode,
        providerLabel: result.mealLog.providerLabel,
        note: result.mealLog.estimationNote ?? null,
        assumptions: result.mealLog.assumptions ?? [],
      } as Prisma.InputJsonValue,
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
  const ideaQuery = typeof params.idea === "string" ? params.idea.trim() : "";

  const calorieSnapshotPromise = activeTab === "calorie" ? agentOrchestrator.runNutrition(user.id) : Promise.resolve(null);
  const mealIdeasSnapshotPromise = activeTab === "meal" ? agentOrchestrator.runMealIdeas(user.id, ideaQuery) : Promise.resolve(null);

  const [pantryItems, logs, nutritionSnapshot, mealIdeasSnapshot] = await Promise.all([
    prisma.pantryItem.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    }),
    prisma.nutritionLog.findMany({
      where: { userId: user.id },
      orderBy: { loggedAt: "desc" },
      take: 30,
    }),
    calorieSnapshotPromise,
    mealIdeasSnapshotPromise,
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

  const mealIdeas = mealIdeasSnapshot?.mealIdeas ?? null;
  const selectedRecipe = mealIdeas?.suggestions[0] ?? null;

  const mealTabHref = ideaQuery ? `/nutrition?tab=meal&idea=${encodeURIComponent(ideaQuery)}` : "/nutrition?tab=meal";
  const calorieTabHref = "/nutrition?tab=calorie";

  return (
    <main className="space-y-4">
      <div className="segmented-tabs md:grid-cols-2">
        <Link href={calorieTabHref} prefetch={false} className="segmented-tab" data-active={activeTab === "calorie"}>
          Calorie Prepping
        </Link>
        <Link href={mealTabHref} prefetch={false} className="segmented-tab" data-active={activeTab === "meal"}>
          Meal Prepping
        </Link>
      </div>

      {activeTab === "calorie" ? (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            <Card title="Daily target">
              <p className="text-3xl font-semibold text-main">{nutritionSnapshot?.caloriesTarget ?? 0} kcal</p>
              <p className="mt-2 text-sm leading-6 text-muted">
                Mifflin-St Jeor + activity multiplier + goal adjustment. Override this in User Profile if needed.
              </p>
            </Card>
            <Card title="Today intake">
              <p className="text-3xl font-semibold text-main">{todayTotals.calories} kcal</p>
              <p className="mt-2 text-sm leading-6 text-soft">Protein {todayTotals.protein.toFixed(1)} g</p>
            </Card>
            <Card title="Protein adherence">
              <p className="text-3xl font-semibold text-main">
                {Math.min(100, (todayTotals.protein / Math.max(1, user.heightCm ? user.heightCm * 0.9 : 140)) * 100).toFixed(0)}%
              </p>
              <p className="mt-2 text-sm leading-6 text-muted">Quick heuristic target based on your current profile.</p>
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
            <Card title="Log a meal" subtitle="Use natural language. AI estimates calories and protein when available, with local rules as fallback.">
              <div className="space-y-3">
                <form action={logMealAction} className="space-y-3">
                  <textarea
                    name="mealText"
                    rows={4}
                    className="w-full px-3 py-3 text-sm leading-6"
                    placeholder='Example: "2 eggs, oatmeal, banana, protein shake"'
                    required
                  />
                  <button type="submit" className="btn-primary">
                    Log meal
                  </button>
                </form>
                <form action={clearTodayMealsAction}>
                  <button type="submit" className="btn-secondary">
                    Clear today&apos;s meals
                  </button>
                </form>
              </div>
            </Card>

            <Card title="Recent meals" subtitle="Latest entries, macros, and confidence score.">
              <div className="space-y-3">
                {logs.slice(0, 8).length > 0 ? (
                  logs.slice(0, 8).map((log) => {
                    const metadata = parseLoggedMealMetadata(log.parsedItems);
                    return (
                    <div key={log.id} className="surface-row p-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-main">{log.rawText}</p>
                          <p className="mt-1 text-xs leading-5 text-muted">
                            {formatDate(log.loggedAt)} | {log.calories} kcal | Protein {log.proteinG.toFixed(1)}g |
                            Carbs {log.carbsG.toFixed(1)}g | Fat {log.fatG.toFixed(1)}g | Confidence{" "}
                            {Math.round(log.confidence * 100)}%
                          </p>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <span className={metadata.mode === "ai" ? "chip chip-accent" : "chip"}>
                              {metadata.mode === "ai" ? `AI estimate / ${metadata.providerLabel}` : "Local estimate"}
                            </span>
                            {metadata.note ? <span className="text-xs text-soft">{metadata.note}</span> : null}
                          </div>
                          {metadata.assumptions.length > 0 ? (
                            <p className="mt-2 text-xs leading-5 text-muted">
                              Assumptions: {metadata.assumptions.slice(0, 2).join(", ")}
                            </p>
                          ) : null}
                        </div>
                        <form action={removeMealAction}>
                          <input type="hidden" name="mealId" value={log.id} />
                          <button type="submit" className="btn-danger px-3 py-2 text-xs">
                            Remove
                          </button>
                        </form>
                      </div>
                    </div>
                  )})
                ) : (
                  <p className="text-sm text-muted">No meals logged yet. Add your first meal above.</p>
                )}
              </div>
            </Card>
          </div>
        </>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
          <Card title="Pantry" subtitle="Add groceries quickly, remove individual items, or clear the list.">
            <form action={quickAddPantryAction} className="space-y-3">
              <textarea
                name="bulkNames"
                rows={3}
                className="w-full px-3 py-3 text-sm leading-6"
                placeholder="Quick add: eggs, chicken, rice, spinach"
                required
              />
              <button type="submit" className="btn-primary w-full">
                Quick add items
              </button>
            </form>

            <form action={addPantryItemAction} className="mt-4 grid gap-2">
              <input name="name" placeholder="Single pantry item" className="w-full px-3 py-3 text-sm" required />
              <input name="quantity" placeholder="Quantity (optional)" className="w-full px-3 py-3 text-sm" />
              <button type="submit" className="btn-secondary w-full">
                Add single item
              </button>
            </form>

            <form action={clearPantryAction} className="mt-3">
              <button type="submit" className="btn-danger w-full">
                Clear pantry
              </button>
            </form>

            <div className="mt-4 max-h-72 overflow-auto space-y-2">
              {pantryItems.length > 0 ? (
                pantryItems.map((item) => (
                  <div key={item.id} className="surface-row flex items-center justify-between gap-3 px-3 py-2">
                    <div>
                      <p className="text-sm font-medium text-main">{item.name}</p>
                      {item.quantity ? <p className="text-xs text-muted">{item.quantity}</p> : null}
                    </div>
                    <form action={removePantryItemAction}>
                      <input type="hidden" name="pantryItemId" value={item.id} />
                      <button type="submit" className="btn-danger px-3 py-2 text-xs">
                        Remove
                      </button>
                    </form>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted">No pantry items yet.</p>
              )}
            </div>
          </Card>

          <div className="space-y-4">
            <Card
              title="Meal helper"
              subtitle="Describe what you want to cook. You will get one pantry-aware recipe at a time."
              titleClassName="text-xl md:text-2xl"
              subtitleClassName="text-base"
            >
              <form action="/nutrition" method="get" className="space-y-3">
                <input type="hidden" name="tab" value="meal" />
                <label className="block">
                  <span className="mb-2 block text-base font-semibold text-main">What do you want to make?</span>
                  <textarea
                    name="idea"
                    defaultValue={ideaQuery}
                    rows={4}
                    placeholder='Example: "Make me a simple high-protein chicken rice bowl from what I have."'
                    className="w-full px-4 py-4 text-base leading-7"
                  />
                </label>
                <p className="text-base leading-7 text-soft">
                  Ask for a dish, a meal type, or a style. Change the prompt if you want a different recipe.
                </p>
                <div className="flex flex-wrap gap-2">
                  <button type="submit" className="btn-primary">
                    Create recipe
                  </button>
                  <Link href="/nutrition?tab=meal" prefetch={false} className="btn-secondary">
                    Reset
                  </Link>
                </div>
              </form>

              <div className="mt-4 flex flex-wrap gap-2">
                {[
                  "Make me a fast high-protein lunch from what I have",
                  "I want a cheap egg and oat breakfast",
                  "Give me a simple chicken pasta dinner",
                  "Make me a portable snack with my groceries",
                ].map((preset) => (
                  <Link
                    key={preset}
                    href={`/nutrition?tab=meal&idea=${encodeURIComponent(preset)}`}
                    prefetch={false}
                    className="chip hover:bg-white/10"
                  >
                    {preset}
                  </Link>
                ))}
              </div>

              {mealIdeas ? (
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <span className={mealIdeas.generationMode === "ai" ? "chip chip-accent" : "chip"}>
                    {mealIdeas.generationMode === "ai" ? `AI recipe / ${mealIdeas.providerLabel}` : "Local recipe"}
                  </span>
                  <p className="text-sm leading-6 text-soft">{mealIdeas.note}</p>
                </div>
              ) : null}
            </Card>

            <Card
              title={selectedRecipe ? selectedRecipe.title : "Recipe"}
              subtitle={
                selectedRecipe
                  ? "Ingredients first, then exact steps in cooking order."
                  : "Write what you want to cook and the app will turn your groceries into one recipe."
              }
              titleClassName="text-xl md:text-2xl"
              subtitleClassName="text-base"
            >
              {selectedRecipe ? (
                <div className="space-y-4">
                  <div className="surface-row p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-lg font-semibold text-main">{selectedRecipe.title}</p>
                        <p className="mt-2 text-base leading-7 text-soft">{selectedRecipe.summary}</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <span className="chip">{selectedRecipe.estimatedMinutes} min</span>
                        <span className="chip">{Math.round(selectedRecipe.pantryCoverage * 100)}% pantry fit</span>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {selectedRecipe.tags.map((tag) => (
                        <span key={`${selectedRecipe.key}-${tag}`} className="chip">
                          {tag.replaceAll("_", " ")}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="grid gap-3 lg:grid-cols-2">
                    <div className="surface-row p-4">
                      <p className="section-kicker">Pantry used</p>
                      <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-7 text-soft">
                        {selectedRecipe.pantryUsed.length > 0 ? (
                          selectedRecipe.pantryUsed.map((item) => <li key={item}>{item}</li>)
                        ) : (
                          <li>No strong pantry matches detected yet.</li>
                        )}
                      </ul>
                    </div>

                    <div className="surface-row p-4">
                      <p className="section-kicker">Need to add</p>
                      <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-7 text-soft">
                        {selectedRecipe.missingPantryItems.length > 0 ? (
                          selectedRecipe.missingPantryItems.map((item) => <li key={item}>{item}</li>)
                        ) : (
                          <li>No important missing items.</li>
                        )}
                      </ul>
                    </div>
                  </div>

                  <div className="surface-row p-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="section-kicker">Ingredients</p>
                      <span className="text-sm text-muted">Follow the amounts listed here</span>
                    </div>
                    <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-7 text-soft">
                      {selectedRecipe.ingredients.map((ingredient) => (
                        <li key={ingredient}>{ingredient}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="surface-row p-4">
                    <p className="section-kicker">Step-by-step guide</p>
                    <div className="mt-4 space-y-3">
                      {selectedRecipe.method.map((step, index) => (
                        <div key={`${selectedRecipe.key}-step-${index + 1}`} className="rounded-2xl border border-white/10 bg-white/4 p-4">
                          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-muted">Step {index + 1}</p>
                          <p className="mt-2 text-base leading-7 text-soft">{step}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {selectedRecipe.tips.length > 0 ? (
                    <div className="surface-row p-4">
                      <p className="section-kicker">Helpful notes</p>
                      <ul className="mt-3 list-disc space-y-2 pl-5 text-base leading-7 text-soft">
                        {selectedRecipe.tips.map((tip) => (
                          <li key={tip}>{tip}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="surface-row p-4">
                  <p className="text-base leading-7 text-soft">
                    No recipe yet. Add groceries on the left, then describe what you want to make.
                  </p>
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </main>
  );
}
