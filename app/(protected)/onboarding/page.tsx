import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Card } from "@/components/Card";
import { OnboardingChat } from "@/components/OnboardingChat";
import { agentOrchestrator } from "@/lib/agents/orchestrator";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

function toStringArray(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.map((entry) => String(entry).trim()).filter(Boolean);
}

function formatFrequencyLabel(min: number | null, max: number | null) {
  if (typeof min === "number" && typeof max === "number") return `${min}-${max} days/week`;
  if (typeof min === "number") return `${min} days/week`;
  if (typeof max === "number") return `Up to ${max} days/week`;
  return "Auto";
}

function formatSplitLabel(split: "PPL" | "UPPER_LOWER" | "FULL_BODY" | "CUSTOM" | null) {
  if (split === "PPL") return "Push / Pull / Legs";
  if (split === "UPPER_LOWER") return "Upper / Lower";
  if (split === "FULL_BODY") return "Full Body";
  if (split === "CUSTOM") return "Custom";
  return "Auto";
}

function listOrFallback(values: string[], fallback = "Auto") {
  if (values.length === 0) return fallback;
  return values.slice(0, 4).join(", ");
}

async function submitOnboarding(formData: FormData) {
  "use server";
  const user = await requireUser();
  const rawGoalText = String(formData.get("goalText") ?? "").trim();
  const rawWeeks = Number(formData.get("durationWeeks") ?? "1");
  const durationWeeks =
    Number.isFinite(rawWeeks) && rawWeeks >= 1 ? Math.min(16, Math.floor(rawWeeks)) : 1;
  if (!rawGoalText) redirect("/onboarding");
  await agentOrchestrator.runOnboarding(user.id, rawGoalText, { durationWeeks });
  revalidatePath("/calendar");
  revalidatePath("/onboarding");
  redirect(`/calendar?updated=${Date.now()}`);
}

async function addCritiqueAction(formData: FormData) {
  "use server";
  const user = await requireUser();
  const text = String(formData.get("text") ?? "").trim();
  if (!text || text.length > 300) return;

  const count = await prisma.planCritique.count({
    where: { userId: user.id, isActive: true },
  });
  if (count >= 10) return;

  await prisma.planCritique.create({
    data: { userId: user.id, text, isActive: true },
  });

  revalidatePath("/onboarding");
  revalidatePath("/calendar");
}

async function deleteCritiqueAction(formData: FormData) {
  "use server";
  const user = await requireUser();
  const critiqueId = String(formData.get("critiqueId") ?? "");
  if (!critiqueId) return;

  await prisma.planCritique.updateMany({
    where: { id: critiqueId, userId: user.id },
    data: { isActive: false },
  });

  revalidatePath("/onboarding");
  revalidatePath("/calendar");
}

export default async function OnboardingPage() {
  const user = await requireUser();

  const [latestGoal, activeCritiques] = await Promise.all([
    prisma.goalProfile.findFirst({
      where: { userId: user.id, isActive: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.planCritique.findMany({
      where: { userId: user.id, isActive: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const structuredGoal = (latestGoal?.structuredGoal as Record<string, unknown> | null) ?? null;
  const focusAreas = toStringArray(structuredGoal?.focusAreas);
  const primaryGoals = toStringArray(latestGoal?.primaryGoals);
  const equipment = toStringArray(latestGoal?.equipment);
  const dislikedExercises = toStringArray(latestGoal?.dislikedExercises);
  const safetyContext = Array.from(
    new Set([...toStringArray(latestGoal?.injuries), ...toStringArray(latestGoal?.painMentions)]),
  );

  return (
    <main className="space-y-4">
      <Card
        title="Build your plan"
        subtitle="Explain your wanted workout week"
      >
        <OnboardingChat submitAction={submitOnboarding} />
      </Card>

      <Card title="Coaching preferences" subtitle="Saved critique the AI should reuse whenever it builds or adjusts your plan.">
        {activeCritiques.length > 0 ? (
          <ul className="mb-4 space-y-2">
            {activeCritiques.map((critique) => (
              <li
                key={critique.id}
                className="surface-row flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <span className="text-sm text-soft">{critique.text}</span>
                <form action={deleteCritiqueAction}>
                  <input type="hidden" name="critiqueId" value={critique.id} />
                  <button
                    type="submit"
                    className="rounded-md px-2 py-1 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50"
                  >
                    Remove
                  </button>
                </form>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-4 text-sm text-muted">No saved critique yet.</p>
        )}

        {activeCritiques.length < 10 ? (
          <form action={addCritiqueAction} className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              name="text"
              className="min-w-0 flex-1 px-3 py-2.5 text-sm"
              placeholder='e.g. "Less chest, more back and rear delts"'
              maxLength={300}
              required
            />
            <button type="submit" className="btn-secondary shrink-0 px-4 py-2.5 text-sm">
              Add
            </button>
          </form>
        ) : (
          <p className="text-xs text-muted">Maximum 10 preferences. Remove one to add another.</p>
        )}
      </Card>

      {latestGoal ? (
        <Card title="Current plan" subtitle={`Updated ${formatDate(latestGoal.updatedAt)}`}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="surface-row p-4">
              <p className="section-kicker">Schedule</p>
              <p className="mt-2 text-sm font-medium text-main">
                {formatFrequencyLabel(latestGoal.frequencyMin, latestGoal.frequencyMax)}
                {latestGoal.sessionMinutes ? ` - ${latestGoal.sessionMinutes} min` : ""}
              </p>
              <p className="mt-0.5 text-sm text-muted">{formatSplitLabel(latestGoal.preferredSplit)}</p>
            </div>
            <div className="surface-row p-4">
              <p className="section-kicker">Goals</p>
              <p className="mt-2 text-sm font-medium text-main">{listOrFallback(primaryGoals)}</p>
              <p className="mt-0.5 text-sm text-muted">Focus: {listOrFallback(focusAreas, "Balanced")}</p>
            </div>
            <div className="surface-row p-4">
              <p className="section-kicker">Equipment</p>
              <p className="mt-2 text-sm font-medium text-main">{listOrFallback(equipment, "Open")}</p>
            </div>
            <div className="surface-row p-4">
              <p className="section-kicker">Avoid</p>
              <p className="mt-2 text-sm font-medium text-main">
                {listOrFallback(dislikedExercises, "Nothing saved")}
              </p>
            </div>
          </div>
          {safetyContext.length > 0 ? (
            <div className="callout-warning mt-3 text-sm">
              Flagged: {safetyContext.join(", ")}. If this worsens, stop and consult a clinician.
            </div>
          ) : null}
        </Card>
      ) : null}
    </main>
  );
}
