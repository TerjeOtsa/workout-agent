import Link from "next/link";
import { Prisma } from "@prisma/client";
import { addDays, startOfDay } from "date-fns";
import { revalidatePath } from "next/cache";
import { Card } from "@/components/Card";
import {
  FormTaskProgress,
  PendingSubmitButton,
  type TaskProgressStep,
} from "@/components/FormActionStatus";
import { MealChat } from "@/components/MealChat";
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

const MEAL_LOG_PROGRESS_STEPS: TaskProgressStep[] = [
  { label: "Reading meal", target: 28, durationMs: 700 },
  { label: "Estimating macros", target: 68, durationMs: 2500 },
  { label: "Checking portions", target: 88, durationMs: 1800 },
  { label: "Saving meal", target: 96, durationMs: 900 },
  { label: "Almost done", target: 99, durationMs: 12000 },
];

const activeMealLogKeys = new Set<string>();

function parsePantryNames(raw: string) {
  return raw
    .split(/,|\n/)
    .map((value) => value.trim())
    .filter(Boolean);
}

function normalizeMealLogKey(userId: string, rawText: string) {
  return `${userId}:${rawText.toLowerCase().replace(/\s+/g, " ").trim()}`;
}

function normalizeMealText(rawText: string) {
  return rawText.toLowerCase().replace(/\s+/g, " ").trim();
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

  const activeKey = normalizeMealLogKey(user.id, rawText);
  if (activeMealLogKeys.has(activeKey)) {
    return;
  }

  activeMealLogKeys.add(activeKey);
  try {
    const recentMealCandidates = await prisma.nutritionLog.findMany({
      where: {
        userId: user.id,
        loggedAt: {
          gte: new Date(Date.now() - 2 * 60 * 1000),
        },
      },
      select: { rawText: true },
    });
    const recentDuplicate = recentMealCandidates.some(
      (log) => normalizeMealText(log.rawText) === normalizeMealText(rawText),
    );
    if (recentDuplicate) {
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
  } finally {
    activeMealLogKeys.delete(activeKey);
  }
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

  const calorieSnapshotPromise = activeTab === "calorie" ? agentOrchestrator.runNutrition(user.id) : Promise.resolve(null);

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
    calorieSnapshotPromise,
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

  const pantryNames = pantryItems.map((item) => item.name);
  const calorieTabHref = "/nutrition?tab=calorie";

  return (
    <main className="space-y-4">
      <div className="segmented-tabs md:grid-cols-2">
        <Link href={calorieTabHref} prefetch={false} className="segmented-tab" data-active={activeTab === "calorie"}>
          Calorie Prepping
        </Link>
        <Link href="/nutrition?tab=meal" prefetch={false} className="segmented-tab" data-active={activeTab === "meal"}>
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
                  <PendingSubmitButton
                    idleLabel="Log meal"
                    pendingLabel="Estimating..."
                    className="btn-primary"
                  />
                  <FormTaskProgress
                    title="Estimating meal"
                    steps={MEAL_LOG_PROGRESS_STEPS}
                  />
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

          <MealChat pantryItems={pantryNames} nutritionGoal={user.nutritionGoal} />
        </div>
      )}
    </main>
  );
}
