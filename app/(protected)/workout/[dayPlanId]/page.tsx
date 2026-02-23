import Link from "next/link";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { Card } from "@/components/Card";
import { agentOrchestrator } from "@/lib/agents/orchestrator";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  findWorkoutSessionForDayPlan,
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

  await updateDayPlanSessionPlan(user.id, dayPlan.id, tuned.updatedExercises);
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
  const existingSession = await findWorkoutSessionForDayPlan(user.id, dayPlan.id);

  return (
    <main className="space-y-4">
      <Card
        title={`${dayPlan.splitLabel ?? "Session"} Plan`}
        subtitle={`${dayPlan.focus ?? "Training session"} | ${dayPlan.durationMinutes ?? 45} min`}
      >
        <p className="text-sm text-slate-600">
          Step 1: review this workout and request changes such as more leg work, less shoulder volume, or easier/harder
          substitutions (for example: chin-up too hard, swap to band-assisted or pulldown). Step 2: when it looks right,
          start the session.
        </p>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <Card title="Planned Exercises">
          {exercises.length > 0 ? (
            <div className="space-y-2">
              {exercises.map((exercise, index) => (
                <div key={`${exercise.exerciseName}-${index}`} className="rounded-md border border-slate-200 p-3">
                  <p className="text-sm font-semibold text-slate-900">{exercise.exerciseName}</p>
                  <p className="text-xs text-slate-600">
                    {exercise.prescribedSets} sets | {exercise.prescribedRepRange} @ RPE {exercise.prescribedRpe}
                  </p>
                  {exercise.notes ? <p className="mt-1 text-xs text-slate-500">{exercise.notes}</p> : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-600">No exercises in this plan yet. Ask the agent to add some.</p>
          )}
        </Card>

        <div className="space-y-4">
          <Card title="Refine Session">
            <form action={tuneSessionAction} className="space-y-2">
              <input type="hidden" name="dayPlanId" value={dayPlan.id} />
              <textarea
                name="instruction"
                rows={4}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                placeholder='Example: "Chin-up is too hard, swap to band-assisted chin-up or lat pulldown"'
                required
              />
              <button type="submit" className="w-full rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white">
                Update Session
              </button>
            </form>
            {existingSession ? (
              <p className="mt-2 text-xs text-slate-600">
                Session already started. Continue logging sets. Editing is available before session start.
              </p>
            ) : null}
          </Card>

          <Card title="Session Start">
            {existingSession ? (
              <Link
                href={`/workout/${dayPlan.id}/run`}
                prefetch={false}
                className="block w-full rounded-md bg-emerald-600 px-3 py-2 text-center text-sm font-semibold text-white"
              >
                Continue Session
              </Link>
            ) : (
              <form action={startSessionAction}>
                <input type="hidden" name="dayPlanId" value={dayPlan.id} />
                <button
                  type="submit"
                  className="w-full rounded-md bg-emerald-600 px-3 py-2 text-sm font-semibold text-white"
                >
                  Start Session
                </button>
              </form>
            )}
          </Card>
        </div>
      </div>
    </main>
  );
}
