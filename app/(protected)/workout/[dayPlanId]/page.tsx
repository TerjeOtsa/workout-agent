import Link from "next/link";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { Card } from "@/components/Card";
import { FormPendingHint, PendingSubmitButton } from "@/components/FormActionStatus";
import { RequestExecutionStatus } from "@/components/RequestExecutionStatus";
import { describeRequestExecution } from "@/lib/agents/execution";
import { agentOrchestrator } from "@/lib/agents/orchestrator";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  findWorkoutSessionForDayPlan,
  parseSessionPlanMetadata,
  parseSessionPlan,
  startWorkoutSessionForDayPlan,
  updateDayPlanSessionPlan,
} from "@/lib/workouts/sessionService";

async function tuneSessionAction(formData: FormData) {
  "use server";
  const user = await requireUser();
  const dayPlanId = String(formData.get("dayPlanId") ?? "");
  const instruction = String(formData.get("instruction") ?? "").trim();
  if (!dayPlanId || !instruction) {
    return;
  }

  const dayPlan = await prisma.calendarDayPlan.findFirst({
    where: { id: dayPlanId, userId: user.id, isRestDay: false },
  });
  if (!dayPlan) {
    return;
  }
  const existingSession = await findWorkoutSessionForDayPlan(user.id, dayPlan.id);
  if (existingSession) {
    revalidatePath(`/workout/${dayPlanId}`);
    return;
  }

  const currentExercises = parseSessionPlan(dayPlan.sessionPlan);
  const tuned = await agentOrchestrator.runSessionTuning(user.id, {
    instruction,
    splitLabel: dayPlan.splitLabel,
    focus: dayPlan.focus,
    currentExercises,
  });

  await updateDayPlanSessionPlan(user.id, dayPlan.id, tuned.updatedExercises, {
    requestExecution: tuned.requestExecution,
    tuningSummary: tuned.summary,
  });
  revalidatePath(`/workout/${dayPlanId}`);
  revalidatePath("/calendar");
}

async function startSessionAction(formData: FormData) {
  "use server";
  const user = await requireUser();
  const dayPlanId = String(formData.get("dayPlanId") ?? "");
  if (!dayPlanId) {
    return;
  }

  const session = await startWorkoutSessionForDayPlan(user.id, dayPlanId);
  if (!session) {
    return;
  }
  revalidatePath(`/workout/${dayPlanId}`);
  redirect(`/workout/${dayPlanId}/run`);
}

export default async function WorkoutPlanPage({
  params,
}: {
  params: Promise<{ dayPlanId: string }>;
}) {
  const user = await requireUser();
  const { dayPlanId } = await params;
  const dayPlan = await prisma.calendarDayPlan.findFirst({
    where: { id: dayPlanId, userId: user.id },
  });
  if (!dayPlan || dayPlan.isRestDay) {
    notFound();
  }

  const exercises = parseSessionPlan(dayPlan.sessionPlan);
  const sessionPlanMetadata = parseSessionPlanMetadata(dayPlan.sessionPlan);
  const existingSession = await findWorkoutSessionForDayPlan(user.id, dayPlan.id);
  const executionSummary = sessionPlanMetadata.requestExecution
    ? describeRequestExecution(sessionPlanMetadata.requestExecution)
    : null;

  return (
    <main className="space-y-5">
      <Card
        className="p-5 md:p-6"
        title={dayPlan.splitLabel ?? "Session"}
        subtitle={`${dayPlan.focus ?? "Training session"} | ${dayPlan.durationMinutes ?? 45} min`}
        titleClassName="text-2xl md:text-3xl"
        subtitleClassName="text-base md:text-lg leading-7"
      >
        {executionSummary ? <RequestExecutionStatus summary={executionSummary} className="mb-5" /> : null}
        <div className="panel-soft p-5">
          <p className="section-kicker text-[0.75rem]">How to adjust this session</p>
          <p className="mt-3 text-base leading-7 text-soft md:text-lg">
            Ask for more or less work, or swap something for an easier or harder version.
          </p>
          {sessionPlanMetadata.tuningSummary ? (
            <p className="mt-2 text-base leading-7 text-muted">{sessionPlanMetadata.tuningSummary}</p>
          ) : (
            <p className="mt-2 text-base leading-7 text-muted">
              Example: chin-ups are too hard, swap to band-assisted chin-ups or pulldowns.
            </p>
          )}
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_380px]">
        <Card
          className="p-5 md:p-6"
          title="Planned exercises"
          subtitle="Read through the session first. Start when the list looks right."
          titleClassName="text-2xl md:text-3xl"
          subtitleClassName="text-base md:text-lg leading-7"
        >
          {exercises.length > 0 ? (
            <div className="space-y-4">
              {exercises.map((exercise, index) => (
                <div key={`${exercise.exerciseName}-${index}`} className="surface-row p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-lg font-semibold text-main md:text-xl">{exercise.exerciseName}</p>
                      <p className="mt-2 text-base leading-7 text-soft">
                        {exercise.prescribedSets} sets | {exercise.prescribedRepRange} | RPE {exercise.prescribedRpe}
                      </p>
                    </div>
                    <span className="chip">#{index + 1}</span>
                  </div>
                  {exercise.notes ? <p className="mt-3 text-base leading-7 text-muted">{exercise.notes}</p> : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-base leading-7 text-muted">No exercises in this plan yet. Ask for a few and rebuild it.</p>
          )}
        </Card>

        <div className="space-y-4">
          <Card
            className="p-5"
            title="Refine session"
            subtitle="Describe what you want to change in plain language."
            titleClassName="text-xl md:text-2xl"
            subtitleClassName="text-base leading-7"
          >
            <form action={tuneSessionAction} className="space-y-4">
              <input type="hidden" name="dayPlanId" value={dayPlan.id} />
              <textarea
                name="instruction"
                rows={5}
                className="w-full px-4 py-4 text-base leading-7"
                placeholder='Example: "Chin-up is too hard, swap to band-assisted chin-up or lat pulldown. Add more hamstring work."'
                required
              />
              <PendingSubmitButton
                idleLabel="Update session"
                pendingLabel="Updating session..."
                className="btn-secondary w-full px-4 py-3 text-base"
              />
              <FormPendingHint
                pendingMessage="Reviewing your request, checking substitutions, and rebuilding the exercise list."
                className="text-sm text-muted"
              />
            </form>
            {existingSession ? (
              <p className="mt-4 text-base leading-7 text-muted">
                Session already started. Continue logging sets. Editing is only available before session start.
              </p>
            ) : null}
          </Card>

          <Card
            className="p-5"
            title="Ready to train?"
            subtitle="When the list looks right, move into the guided workout screen."
            titleClassName="text-xl md:text-2xl"
            subtitleClassName="text-base leading-7"
          >
            {existingSession ? (
              <Link href={`/workout/${dayPlan.id}/run`} prefetch={false} className="btn-positive w-full px-4 py-3 text-base">
                Continue session
              </Link>
            ) : (
              <form action={startSessionAction} className="space-y-3">
                <input type="hidden" name="dayPlanId" value={dayPlan.id} />
                <PendingSubmitButton
                  idleLabel="Start session"
                  pendingLabel="Preparing session..."
                  className="btn-positive w-full px-4 py-3 text-base"
                />
                <FormPendingHint
                  pendingMessage="Setting up the session log and loading your current records."
                  className="text-sm text-muted"
                />
              </form>
            )}
          </Card>
        </div>
      </div>
    </main>
  );
}
