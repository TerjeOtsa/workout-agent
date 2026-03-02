import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AgentModeIndicator } from "@/components/AgentModeIndicator";
import { Card } from "@/components/Card";
import {
  FormPendingHint,
  FormTaskProgress,
  PendingSubmitButton,
  WEEK_BUILD_PROGRESS_STEPS,
} from "@/components/FormActionStatus";
import { InlineInfoTip } from "@/components/InlineInfoTip";
import { RequestExecutionStatus } from "@/components/RequestExecutionStatus";
import { describePlannerExecution } from "@/lib/agents/execution";
import { agentOrchestrator } from "@/lib/agents/orchestrator";
import { getAgentExecutionModeSummary } from "@/lib/agents/mode";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

const EXAMPLE_PROMPTS = [
  "I can train 4 days a week for 45 minutes. I want more leg work.",
  "Home gym, 3 days, mostly strength. My shoulder gets cranky overhead.",
  "I like push pull legs. I can train 5 days and want hard sessions.",
  "Beginner, full body, 3 days, simple plan, easy to follow.",
] as const;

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

function listOrFallback(values: string[], fallback = "Auto") {
  if (values.length === 0) {
    return fallback;
  }
  return values.slice(0, 4).join(", ");
}

function compactPrompt(text: string) {
  return text.trim().replace(/\s+/g, " ").slice(0, 180);
}

async function submitOnboarding(formData: FormData) {
  "use server";

  const user = await requireUser();
  const rawGoalText = String(formData.get("goalText") ?? "").trim();
  if (!rawGoalText) {
    redirect("/onboarding");
  }

  await agentOrchestrator.runOnboarding(user.id, rawGoalText);
  revalidatePath("/calendar");
  revalidatePath("/onboarding");
  redirect(`/calendar?updated=${Date.now()}`);
}

export default async function OnboardingPage() {
  const user = await requireUser();
  const modeSummary = getAgentExecutionModeSummary();

  const latestGoal = await prisma.goalProfile.findFirst({
    where: { userId: user.id, isActive: true },
    orderBy: { createdAt: "desc" },
  });

  const structuredGoal = (latestGoal?.structuredGoal as Record<string, unknown> | null) ?? null;
  const focusAreas = toStringArray(structuredGoal?.focusAreas);
  const primaryGoals = toStringArray(latestGoal?.primaryGoals);
  const equipment = toStringArray(latestGoal?.equipment);
  const dislikedExercises = toStringArray(latestGoal?.dislikedExercises);
  const plannerExecution =
    structuredGoal?.requestExecution && typeof structuredGoal.requestExecution === "object"
      ? describePlannerExecution(structuredGoal.requestExecution as Parameters<typeof describePlannerExecution>[0])
      : null;
  const safetyContext = Array.from(
    new Set([...toStringArray(latestGoal?.injuries), ...toStringArray(latestGoal?.painMentions)]),
  );

  return (
    <main className="space-y-5">
      <Card
        className="p-5 md:p-6"
        title="Workout Planner"
        subtitle="Write it the way you would say it to a coach."
        titleClassName="text-xl md:text-2xl"
        subtitleClassName="text-base md:text-lg leading-7"
      >
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_384px]">
          <div className="space-y-5">
            <AgentModeIndicator summary={modeSummary} />
            {plannerExecution ? <RequestExecutionStatus summary={plannerExecution} /> : null}

            <form action={submitOnboarding} className="panel-soft space-y-5 p-5 sm:p-6">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <p className="section-kicker text-[0.75rem]">Your note</p>
                  <InlineInfoTip title="What to include">
                    <p>
                      Say how often you want to train, how much time you have, what gear you have, and anything you
                      want to avoid.
                    </p>
                  </InlineInfoTip>
                </div>
                <p className="text-base leading-7 text-soft">One message is enough.</p>
              </div>

              <label className="block">
                <span className="mb-2 block text-sm font-semibold uppercase tracking-wide text-muted">
                  What do you want?
                </span>
                <textarea
                  name="goalText"
                  rows={7}
                  className="w-full px-4 py-4 text-base leading-7"
                  placeholder='I can train 4 days a week for 45 minutes. Home gym. I want bigger legs and less shoulder irritation.'
                  defaultValue={latestGoal?.rawText ?? ""}
                  required
                />
              </label>

              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted">
                  <span>Need an example?</span>
                  <InlineInfoTip title="Example prompts" panelClassName="left-0 right-auto">
                    <ul className="space-y-2">
                      {EXAMPLE_PROMPTS.map((prompt) => (
                        <li key={prompt}>{prompt}</li>
                      ))}
                    </ul>
                  </InlineInfoTip>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <PendingSubmitButton
                    idleLabel="Build week"
                    pendingLabel="Building week..."
                    className="btn-primary px-5 py-3 text-base"
                  />
                  <FormPendingHint
                    pendingMessage="Reading your note and building your week."
                    idleMessage={`${modeSummary.badgeLabel}. The app pulls the details from your note.`}
                    className="text-sm text-muted"
                  />
                </div>
                <Link href="/calendar" prefetch={false} className="btn-secondary px-5 py-3 text-base">
                  See calendar
                </Link>
              </div>

              <FormTaskProgress
                title="Building your week"
                steps={WEEK_BUILD_PROGRESS_STEPS}
                className="mt-1"
              />
            </form>
          </div>

          <div className="space-y-5">
            <div className="panel-soft p-5">
              <div className="flex items-center gap-2">
                <p className="section-kicker text-[0.75rem]">Quick tip</p>
                <InlineInfoTip title="What the planner reads" panelClassName="left-0 right-auto">
                  <ul className="space-y-2">
                    <li>Training frequency, split, and session length</li>
                    <li>Equipment limits and home or gym context</li>
                    <li>Main goals like strength, hypertrophy, fat loss, or rehab</li>
                    <li>Exercises to favor, avoid, or modify</li>
                    <li>Pain or injury notes that should make the week more conservative</li>
                  </ul>
                </InlineInfoTip>
              </div>
              <p className="mt-3 text-base leading-7 text-soft">Keep it simple. Add only what matters.</p>
            </div>

            <div className="panel-soft p-5">
              <p className="section-kicker text-[0.75rem]">Current plan</p>
              {latestGoal ? (
                <div className="space-y-4 text-base">
                  <div className="surface-row p-4">
                    <p className="section-kicker text-[0.75rem]">Last note</p>
                    <p className="mt-2 leading-7 text-soft">{compactPrompt(latestGoal.rawText)}</p>
                  </div>
                  <div className="surface-row p-4">
                    <p className="section-kicker text-[0.75rem]">Schedule</p>
                    <p className="mt-2 text-soft">
                      {formatFrequencyLabel(latestGoal.frequencyMin, latestGoal.frequencyMax)} |{" "}
                      {formatSplitLabel(latestGoal.preferredSplit)}
                      {latestGoal.sessionMinutes ? ` | ${latestGoal.sessionMinutes} min` : ""}
                    </p>
                  </div>
                  <div className="surface-row p-4">
                    <p className="section-kicker text-[0.75rem]">Focus</p>
                    <p className="mt-2 text-soft">
                      Goals: {listOrFallback(primaryGoals)}. Focus: {listOrFallback(focusAreas, "Balanced")}.
                    </p>
                  </div>
                  <div className="surface-row p-4">
                    <p className="section-kicker text-[0.75rem]">Limits</p>
                    <p className="mt-2 text-soft">
                      Equipment: {listOrFallback(equipment, "Open")}. Avoid: {listOrFallback(dislikedExercises, "None saved")}.
                    </p>
                  </div>
                  {safetyContext.length > 0 ? (
                    <div className="callout-warning text-base leading-7">
                      You mentioned: {safetyContext.join(", ")}. If that gets worse, stop and get checked by a
                      clinician.
                    </div>
                  ) : null}
                  <p className="text-sm text-muted">Updated {formatDate(latestGoal.updatedAt)}</p>
                </div>
              ) : (
                <p className="text-base leading-7 text-muted">Build a week and it will show up here.</p>
              )}
            </div>
          </div>
        </div>
      </Card>
    </main>
  );
}

