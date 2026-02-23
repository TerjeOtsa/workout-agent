import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Card } from "@/components/Card";
import { OnboardingConstraintWizard } from "@/components/OnboardingConstraintWizard";
import { agentOrchestrator } from "@/lib/agents/orchestrator";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

const SPLIT_OPTIONS = ["PPL", "UPPER_LOWER", "FULL_BODY"] as const;

const EQUIPMENT_PRESETS = [
  "home gym",
  "commercial gym",
  "dumbbells",
  "barbell",
  "kettlebells",
  "bodyweight",
  "machine",
  "cable",
  "resistance bands",
  "no machines",
  "no barbell",
  "minimal equipment",
  "no squat rack",
  "no bench",
  "trap bar",
  "smith machine",
  "pull up bar",
  "apartment friendly",
];

function parseNullableInt(value: FormDataEntryValue | null) {
  const raw = String(value ?? "").trim();
  if (!raw) {
    return null;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return Math.floor(parsed);
}

function parseSelections(values: FormDataEntryValue[]) {
  const unique = new Set<string>();
  for (const value of values) {
    const normalized = String(value).trim().toLowerCase();
    if (normalized) {
      unique.add(normalized);
    }
  }
  return Array.from(unique);
}

function toStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((entry) => String(entry).trim())
    .filter(Boolean);
}

function formatFrequencyLabel(min: number | null, max: number | null) {
  if (typeof min === "number" && typeof max === "number") {
    return `${min}-${max} days/week`;
  }
  if (typeof min === "number") {
    return `${min} days/week`;
  }
  if (typeof max === "number") {
    return `Up to ${max} days/week`;
  }
  return "Auto";
}

function formatSplitLabel(split: "PPL" | "UPPER_LOWER" | "FULL_BODY" | "CUSTOM" | null) {
  if (split === "PPL") return "Push / Pull / Legs";
  if (split === "UPPER_LOWER") return "Upper / Lower";
  if (split === "FULL_BODY") return "Full Body";
  if (split === "CUSTOM") return "Custom";
  return "Auto";
}

function listOrFallback(values: string[], fallback = "Not set") {
  if (values.length === 0) {
    return fallback;
  }
  return values.join(", ");
}

async function submitOnboarding(formData: FormData) {
  "use server";

  const user = await requireUser();
  const rawGoalText = String(formData.get("goalText") ?? "").trim();
  if (!rawGoalText) {
    redirect("/onboarding");
  }

  const frequencyMin = parseNullableInt(formData.get("frequencyMin"));
  const frequencyMax = parseNullableInt(formData.get("frequencyMax"));
  const preferredSplit = String(formData.get("preferredSplit") ?? "").trim();
  const sessionMinutes = parseNullableInt(formData.get("sessionMinutes"));
  const equipment = parseSelections(formData.getAll("equipment"));
  const primaryGoals = parseSelections(formData.getAll("primaryGoals"));
  const focusAreas = parseSelections(formData.getAll("focusAreas"));
  const likedExercises = parseSelections(formData.getAll("likedExercises"));
  const dislikedExercises = parseSelections(formData.getAll("dislikedExercises"));
  const injuries = parseSelections(formData.getAll("injuries"));
  const painMentions = parseSelections(formData.getAll("painMentions"));

  const structuredOverrides: {
    frequencyMin?: number | null;
    frequencyMax?: number | null;
    preferredSplit?: "PPL" | "UPPER_LOWER" | "FULL_BODY" | "CUSTOM" | null;
    sessionMinutes?: number | null;
    equipment?: string[];
    primaryGoals?: string[];
    focusAreas?: string[];
    likedExercises?: string[];
    dislikedExercises?: string[];
    injuries?: string[];
    painMentions?: string[];
  } = {};

  if (typeof frequencyMin === "number") {
    structuredOverrides.frequencyMin = frequencyMin;
  }
  if (typeof frequencyMax === "number") {
    structuredOverrides.frequencyMax = frequencyMax;
  }
  if (preferredSplit === "AUTO") {
    structuredOverrides.preferredSplit = null;
  } else if (SPLIT_OPTIONS.includes(preferredSplit as (typeof SPLIT_OPTIONS)[number])) {
    structuredOverrides.preferredSplit = preferredSplit as "PPL" | "UPPER_LOWER" | "FULL_BODY";
  }
  if (typeof sessionMinutes === "number") {
    structuredOverrides.sessionMinutes = sessionMinutes;
  }
  if (equipment.length > 0) {
    structuredOverrides.equipment = equipment;
  }
  if (primaryGoals.length > 0) {
    structuredOverrides.primaryGoals = primaryGoals;
  }
  if (focusAreas.length > 0) {
    structuredOverrides.focusAreas = focusAreas;
  }
  if (likedExercises.length > 0) {
    structuredOverrides.likedExercises = likedExercises;
  }
  if (dislikedExercises.length > 0) {
    structuredOverrides.dislikedExercises = dislikedExercises;
  }
  if (injuries.length > 0) {
    structuredOverrides.injuries = injuries;
  }
  if (painMentions.length > 0) {
    structuredOverrides.painMentions = painMentions;
  }

  await agentOrchestrator.runOnboarding(user.id, rawGoalText, {
    structuredOverrides,
  });
  revalidatePath("/calendar");
  revalidatePath("/onboarding");
  redirect(`/calendar?updated=${Date.now()}`);
}

export default async function OnboardingPage() {
  const user = await requireUser();

  const [latestGoal, exerciseLibrary] = await Promise.all([
    prisma.goalProfile.findFirst({
      where: { userId: user.id, isActive: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.exercise.findMany({
      select: {
        name: true,
        equipment: true,
      },
      orderBy: { name: "asc" },
    }),
  ]);

  const exerciseSuggestions = exerciseLibrary.map((exercise) => exercise.name);
  const equipmentSuggestions = Array.from(
    new Set([...EQUIPMENT_PRESETS, ...exerciseLibrary.map((exercise) => exercise.equipment)]),
  ).sort((a, b) => a.localeCompare(b));

  const defaults = {
    frequencyMin: latestGoal?.frequencyMin ?? null,
    frequencyMax: latestGoal?.frequencyMax ?? null,
    preferredSplit: latestGoal?.preferredSplit ?? null,
    sessionMinutes: latestGoal?.sessionMinutes ?? null,
    equipment: toStringArray(latestGoal?.equipment),
    primaryGoals: toStringArray(latestGoal?.primaryGoals),
    focusAreas: toStringArray((latestGoal?.structuredGoal as Record<string, unknown> | null)?.focusAreas),
    likedExercises: toStringArray(latestGoal?.likedExercises),
    dislikedExercises: toStringArray(latestGoal?.dislikedExercises),
    injuries: toStringArray(latestGoal?.injuries),
    painMentions: toStringArray(latestGoal?.painMentions),
  };
  const safetyContext = Array.from(new Set([...defaults.injuries, ...defaults.painMentions]));

  return (
    <main className="space-y-4">
      <Card
        title="Set Your Training Goals"
        subtitle="Write your goals naturally, then confirm key constraints so your weekly plan fits your real schedule."
      >
        <form action={submitOnboarding} className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-600">Goal Prompt</span>
            <textarea
              name="goalText"
              rows={5}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              placeholder='Example: "I wanna train 5-6 days a week, push pull legs, 45 min, home gym, focus on legs, avoid barbell deadlifts."'
              defaultValue={latestGoal?.rawText ?? ""}
              required
            />
          </label>

          <OnboardingConstraintWizard
            defaults={defaults}
            equipmentSuggestions={equipmentSuggestions}
            exerciseSuggestions={exerciseSuggestions}
          />

          <button
            type="submit"
            className="rounded-md bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
          >
            Save Goals and Build Week
          </button>
        </form>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card title="Saved Preferences" subtitle="This profile is used to build and update your week.">
          {latestGoal ? (
            <dl className="space-y-2 text-sm text-slate-800">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">Training Frequency</dt>
                <dd>{formatFrequencyLabel(defaults.frequencyMin, defaults.frequencyMax)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">Split</dt>
                <dd>{formatSplitLabel(defaults.preferredSplit)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">Session Length</dt>
                <dd>{defaults.sessionMinutes ? `${defaults.sessionMinutes} minutes` : "Auto"}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">Primary Goals</dt>
                <dd>{listOrFallback(defaults.primaryGoals)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">Focus Areas</dt>
                <dd>{listOrFallback(defaults.focusAreas)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">Equipment</dt>
                <dd>{listOrFallback(defaults.equipment)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">Liked Exercises</dt>
                <dd>{listOrFallback(defaults.likedExercises)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">Exercises to Avoid</dt>
                <dd>{listOrFallback(defaults.dislikedExercises)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-600">Last Updated</dt>
                <dd>{formatDate(latestGoal.updatedAt)}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-sm text-slate-600">No goal profile saved yet.</p>
          )}
        </Card>

        <Card title="Next Step">
          {latestGoal ? (
            <div className="space-y-3 text-sm text-slate-800">
              <p>Your weekly schedule has been updated from your latest goals.</p>
              <ul className="list-disc space-y-1 pl-5">
                <li>Open your calendar and review each training day.</li>
                <li>Tune any session before you start it.</li>
                <li>Log your sets and effort so next-week recommendations improve.</li>
              </ul>
              <Link
                href="/calendar"
                prefetch={false}
                className="inline-flex rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white"
              >
                Open Calendar
              </Link>
              {safetyContext.length > 0 ? (
                <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Safety context saved: {safetyContext.join(", ")}. If symptoms get worse, pause training and contact
                  a licensed clinician.
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-slate-600">Save your goals to generate your first week.</p>
          )}
        </Card>
      </div>
    </main>
  );
}
