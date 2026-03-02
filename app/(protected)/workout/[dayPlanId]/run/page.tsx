import Link from "next/link";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { Card } from "@/components/Card";
import { FormPendingHint, PendingSubmitButton } from "@/components/FormActionStatus";
import { agentOrchestrator } from "@/lib/agents/orchestrator";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { evaluateOverloadReward, pickBestSetByVolume } from "@/lib/workouts/gamification";
import {
  findWorkoutSessionForDayPlan,
  getExerciseWorkingRecord,
  markDayPlanCompleted,
  startWorkoutSessionForDayPlan,
} from "@/lib/workouts/sessionService";

function toIndex(value: string | undefined, fallback: number) {
  if (!value) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.floor(parsed));
}

function parseRepRangeMiddle(repRange: string | null | undefined) {
  if (!repRange) {
    return null;
  }
  const match = repRange.match(/(\d+)\s*-\s*(\d+)/);
  if (!match) {
    const direct = Number(repRange);
    if (!Number.isFinite(direct)) {
      return null;
    }
    return Math.max(1, Math.floor(direct));
  }
  const low = Number(match[1]);
  const high = Number(match[2]);
  if (!Number.isFinite(low) || !Number.isFinite(high)) {
    return null;
  }
  return Math.max(1, Math.round((low + high) / 2));
}

async function logSetAction(formData: FormData) {
  "use server";
  const user = await requireUser();
  const dayPlanId = String(formData.get("dayPlanId") ?? "");
  const sessionExerciseId = String(formData.get("sessionExerciseId") ?? "");
  const weightKg = Number(formData.get("weightKg"));
  const reps = Number(formData.get("reps"));
  const rpe = Number(formData.get("rpe"));
  const afterAction = String(formData.get("afterAction") ?? "").trim().toLowerCase();
  const nextEx = Number(formData.get("nextEx"));
  const currentEx = Number(formData.get("currentEx"));

  if (!dayPlanId || !sessionExerciseId || !Number.isFinite(weightKg) || !Number.isFinite(reps)) {
    return;
  }

  const sessionExercise = await prisma.sessionExercise.findUnique({
    where: { id: sessionExerciseId },
    include: {
      workoutSession: true,
      exercise: true,
    },
  });
  if (!sessionExercise || sessionExercise.workoutSession.userId !== user.id) {
    return;
  }

  const previousSets = await prisma.setLog.findMany({
    where: {
      sessionExercise: {
        exerciseId: sessionExercise.exerciseId,
        workoutSession: {
          userId: user.id,
        },
      },
    },
    select: {
      weightKg: true,
      reps: true,
    },
    take: 300,
    orderBy: { createdAt: "desc" },
  });
  const previousBestSet = pickBestSetByVolume(previousSets);
  const reward = evaluateOverloadReward({
    previousBestSet,
    currentSet: {
      weightKg,
      reps,
    },
    isCompound: sessionExercise.exercise.isCompound,
  });

  const existingCount = await prisma.setLog.count({
    where: { sessionExerciseId },
  });

  await prisma.setLog.create({
    data: {
      sessionExerciseId,
      setNumber: existingCount + 1,
      weightKg,
      reps,
      rpe: Number.isFinite(rpe) && rpe > 0 ? rpe : null,
    },
  });

  const totalSets = await prisma.setLog.count({
    where: { sessionExerciseId },
  });
  const targetSets = sessionExercise.prescribedSets ?? totalSets;
  const adherenceScore = Math.min(1, totalSets / Math.max(1, targetSets));
  await prisma.workoutSession.update({
    where: { id: sessionExercise.workoutSessionId },
    data: {
      adherenceScore,
    },
  });

  revalidatePath(`/workout/${dayPlanId}/run`);
  revalidatePath("/progress");
  const fallbackIndex = Number.isFinite(currentEx) ? Math.max(0, Math.floor(currentEx)) : 0;
  const destinationIndex =
    afterAction === "next" && Number.isFinite(nextEx) && nextEx >= 0 ? Math.floor(nextEx) : fallbackIndex;
  const params = new URLSearchParams({ ex: String(destinationIndex) });
  if (reward.award) {
    params.set("reward", "overload");
    params.set("gain", (reward.volumeGainPct * 100).toFixed(1));
    params.set("exercise", sessionExercise.exercise.name);
  }
  redirect(`/workout/${dayPlanId}/run?${params.toString()}`);
}

async function painAction(formData: FormData) {
  "use server";
  const user = await requireUser();
  const dayPlanId = String(formData.get("dayPlanId") ?? "");
  const workoutSessionId = String(formData.get("workoutSessionId") ?? "");
  const sessionExerciseId = String(formData.get("sessionExerciseId") ?? "");
  const location = String(formData.get("location") || "");
  const painType = String(formData.get("painType") || "other").trim().toLowerCase() || "other";
  const severity = Number(formData.get("severity") || 0);
  const whenOccurred = String(formData.get("whenOccurred") || "");
  const aggravatingMovement = String(formData.get("aggravatingMovement") || "");
  const notes = String(formData.get("notes") || "");

  const normalizedSeverity = Number.isFinite(severity) ? Math.max(0, Math.min(10, Math.floor(severity))) : Number.NaN;
  if (!dayPlanId || !workoutSessionId || !Number.isFinite(normalizedSeverity)) {
    return;
  }

  const linkedSessionExercise = sessionExerciseId
    ? await prisma.sessionExercise.findUnique({
        where: { id: sessionExerciseId },
      })
    : null;
  const exerciseId = linkedSessionExercise?.exerciseId ?? null;
  const linkedExercise = exerciseId
    ? await prisma.exercise.findUnique({
        where: { id: exerciseId },
        select: { name: true },
      })
    : null;
  const normalizedLocation = location.trim() || linkedExercise?.name || "unspecified";

  const safety =
    normalizedSeverity > 0
      ? await agentOrchestrator.runPainSafety(user.id, {
          symptomText: `${whenOccurred}. ${aggravatingMovement}. ${notes}`.trim(),
          severity: normalizedSeverity,
          location: normalizedLocation,
          exerciseName: linkedExercise?.name,
        })
      : {
          redFlags: [],
          guidance: "No pain flag recorded in this check-in.",
          modifications: [],
          shouldEscalate: false,
        };

  await prisma.painLog.create({
    data: {
      userId: user.id,
      workoutSessionId,
      sessionExerciseId: sessionExerciseId || null,
      exerciseId,
      location: normalizedLocation,
      painType,
      severity: normalizedSeverity,
      whenOccurred: whenOccurred || null,
      aggravatingMovement: aggravatingMovement || null,
      notes: notes || null,
      redFlags: safety.redFlags,
      escalationGuidance: safety.guidance,
    },
  });

  revalidatePath(`/workout/${dayPlanId}/run`);
}

async function completeSessionAction(formData: FormData) {
  "use server";
  const user = await requireUser();
  const dayPlanId = String(formData.get("dayPlanId") ?? "");
  if (!dayPlanId) {
    return;
  }
  const completion = await markDayPlanCompleted(user.id, dayPlanId);
  revalidatePath("/calendar");
  revalidatePath("/progress");
  revalidatePath("/");
  redirect(`/calendar?streak=${completion.currentStreak}`);
}

export default async function RunWorkoutSessionPage({
  params,
  searchParams,
}: {
  params: Promise<{ dayPlanId: string }>;
  searchParams: Promise<{ ex?: string; reward?: string; gain?: string; exercise?: string }>;
}) {
  const user = await requireUser();
  const { dayPlanId } = await params;
  const { ex, reward, gain, exercise } = await searchParams;
  const dayPlan = await prisma.calendarDayPlan.findFirst({
    where: { id: dayPlanId, userId: user.id, isRestDay: false },
  });
  if (!dayPlan) {
    notFound();
  }

  const session =
    (await findWorkoutSessionForDayPlan(user.id, dayPlan.id)) ?? (await startWorkoutSessionForDayPlan(user.id, dayPlan.id));
  if (!session || session.sessionExercises.length === 0) {
    return (
      <main className="space-y-4">
        <Card title="No exercises ready">
          <p className="text-sm text-muted">No exercises are available in this session yet.</p>
          <Link href={`/workout/${dayPlan.id}`} prefetch={false} className="btn-secondary mt-3">
            Back to session builder
          </Link>
        </Card>
      </main>
    );
  }

  const currentIndex = Math.min(toIndex(ex, 0), session.sessionExercises.length - 1);
  const currentExercise = session.sessionExercises[currentIndex];
  const currentRecord = await getExerciseWorkingRecord(user.id, currentExercise.exerciseId);
  const latestPain = await prisma.painLog.findFirst({
    where: {
      userId: user.id,
      workoutSessionId: session.id,
      sessionExerciseId: currentExercise.id,
    },
    orderBy: { createdAt: "desc" },
  });
  const lastLoggedSet = currentExercise.setLogs[currentExercise.setLogs.length - 1];
  const suggestedWeightKg = lastLoggedSet?.weightKg ?? currentRecord?.heaviestSet.weightKg ?? null;
  const suggestedReps = lastLoggedSet?.reps ?? parseRepRangeMiddle(currentExercise.prescribedRepRange) ?? null;
  const suggestedEffort = lastLoggedSet?.rpe ?? currentExercise.prescribedRpe ?? null;
  const hasNextExercise = currentIndex < session.sessionExercises.length - 1;
  const nextExerciseIndex = hasNextExercise ? currentIndex + 1 : null;
  const showReward = reward === "overload";
  const rewardGain = Number(gain);
  const rewardExercise = typeof exercise === "string" && exercise.trim() ? exercise.trim() : currentExercise.exercise.name;
  const targetSetCount = currentExercise.prescribedSets ?? currentExercise.setLogs.length;
  const loggedSetCount = currentExercise.setLogs.length;
  const loggedWeightKg = lastLoggedSet?.weightKg ?? null;
  const loggedReps = lastLoggedSet?.reps ?? null;
  const loggedEffort = lastLoggedSet?.rpe ?? null;

  return (
    <main className="space-y-5">
      {showReward ? (
        <Card className="border-emerald-300/20 bg-[linear-gradient(135deg,rgba(34,197,94,0.18),rgba(20,184,166,0.14))]">
          <div className="flex items-start gap-3">
            <div className="rounded-full bg-emerald-500/90 p-2 text-white">
              <svg
                viewBox="0 0 24 24"
                width="20"
                height="20"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M8 21h8" />
                <path d="M12 17v4" />
                <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
                <path d="M5 7H4a2 2 0 0 0 0 4h2" />
                <path d="M19 7h1a2 2 0 0 1 0 4h-2" />
              </svg>
            </div>
            <div>
              <p className="text-sm font-semibold text-main">Progressive overload hit</p>
              <p className="mt-1 text-sm leading-6 text-soft">
                {rewardExercise} improved by {Number.isFinite(rewardGain) ? `${rewardGain.toFixed(1)}%` : "a new best"} in
                weight x reps.
              </p>
            </div>
          </div>
        </Card>
      ) : null}

      <Card
        className="p-5 md:p-6"
        title={`Exercise ${currentIndex + 1} of ${session.sessionExercises.length}`}
        subtitle={dayPlan.splitLabel ?? "Workout"}
        titleClassName="text-2xl md:text-3xl"
        subtitleClassName="text-base md:text-lg leading-7"
      >
        <div className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <p className="section-kicker text-[0.75rem]">Current exercise</p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-main md:text-5xl">
                {currentExercise.exercise.name}
              </h1>
              <p className="mt-3 max-w-3xl text-base leading-7 text-soft md:text-lg">
                Do the set, then enter what you actually lifted. Keep it simple: weight, reps, and effort if you want.
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-right">
              <p className="section-kicker text-[0.75rem]">Sets logged</p>
              <p className="mt-2 text-2xl font-semibold text-main md:text-3xl">
                {loggedSetCount}/{targetSetCount}
              </p>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <div className="surface-row p-4">
              <p className="section-kicker text-[0.75rem]">Best previous set</p>
              {currentRecord ? (
                <>
                  <p className="mt-3 text-2xl font-semibold text-main md:text-3xl">
                    {currentRecord.heaviestSet.weightKg} kg x {currentRecord.heaviestSet.reps}
                  </p>
                  <p className="mt-2 text-sm leading-6 text-muted md:text-base">
                    Estimated max: {currentRecord.bestE1rm.value.toFixed(1)} kg
                  </p>
                </>
              ) : (
                <p className="mt-3 text-base leading-7 text-muted">No previous record for this exercise yet.</p>
              )}
            </div>
            <div className="surface-row p-4">
              <p className="section-kicker text-[0.75rem]">Today&apos;s goal</p>
              <p className="mt-3 text-2xl font-semibold text-main md:text-3xl">
                {targetSetCount} x {currentExercise.prescribedRepRange ?? "n/a"}
              </p>
              <p className="mt-2 text-sm leading-6 text-muted md:text-base">
                Effort target: {currentExercise.prescribedRpe ?? "optional"} / 10
              </p>
            </div>
            <div className="surface-row p-4">
              <p className="section-kicker text-[0.75rem]">Last set this session</p>
              <p className="mt-3 text-2xl font-semibold text-main md:text-3xl">
                {loggedWeightKg !== null && loggedReps !== null ? `${loggedWeightKg} kg x ${loggedReps}` : "Not logged yet"}
              </p>
              <p className="mt-2 text-sm leading-6 text-muted md:text-base">
                {loggedEffort ? `Effort ${loggedEffort} / 10` : "No effort note yet"}
              </p>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.5fr)_360px]">
        <Card
          className="p-5 md:p-6"
          title="Log this set"
          subtitle="Enter the set you just did."
          titleClassName="text-2xl md:text-3xl"
          subtitleClassName="text-base md:text-lg leading-7"
        >
          <form action={logSetAction} className="space-y-5">
            <input type="hidden" name="dayPlanId" value={dayPlan.id} />
            <input type="hidden" name="sessionExerciseId" value={currentExercise.id} />
            <input type="hidden" name="currentEx" value={currentIndex} />
            {nextExerciseIndex !== null ? <input type="hidden" name="nextEx" value={nextExerciseIndex} /> : null}
            <div className="rounded-2xl border border-white/10 bg-white/4 p-4">
              <p className="text-sm font-medium leading-6 text-soft md:text-base">
                Suggested start:
                {" "}
                {suggestedWeightKg !== null ? `${suggestedWeightKg} kg` : "add weight"}
                {" / "}
                {suggestedReps !== null ? `${suggestedReps} reps` : "add reps"}
                {suggestedEffort !== null ? ` / effort ${suggestedEffort}` : ""}
              </p>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-main md:text-base">Weight (kg)</span>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  name="weightKg"
                  placeholder="Example: 50"
                  defaultValue={suggestedWeightKg ?? ""}
                  className="w-full px-4 py-4 text-lg"
                  required
                />
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-main md:text-base">Reps</span>
                <input
                  type="number"
                  step="1"
                  min={1}
                  name="reps"
                  placeholder="Example: 8"
                  defaultValue={suggestedReps ?? ""}
                  className="w-full px-4 py-4 text-lg"
                  required
                />
              </label>
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-main md:text-base">Effort (optional)</span>
                <input
                  type="number"
                  step="0.5"
                  min={1}
                  max={10}
                  name="rpe"
                  placeholder="1 to 10"
                  defaultValue={suggestedEffort ?? ""}
                  className="w-full px-4 py-4 text-lg"
                />
                <span className="mt-2 block text-sm leading-6 text-muted">10 means all-out.</span>
              </label>
            </div>
            <div className="flex flex-wrap gap-3">
              <PendingSubmitButton
                idleLabel="Save set"
                pendingLabel="Saving set..."
                className="btn-secondary px-5 py-3 text-base"
              />
              {hasNextExercise ? (
                <PendingSubmitButton
                  idleLabel="Save + next exercise"
                  pendingLabel="Saving and moving on..."
                  name="afterAction"
                  value="next"
                  className="btn-primary px-5 py-3 text-base"
                />
              ) : null}
            </div>
            <FormPendingHint
              pendingMessage="Saving your set, updating adherence, and checking for overload wins."
              className="text-sm text-muted"
            />
          </form>

          <div className="mt-5 space-y-3">
            <p className="section-kicker text-[0.75rem]">Sets logged</p>
            {currentExercise.setLogs.length > 0 ? (
              currentExercise.setLogs.map((setLog) => (
                <div key={setLog.id} className="surface-row flex flex-wrap items-center justify-between gap-4 p-4">
                  <div>
                    <p className="text-base font-semibold text-main md:text-lg">Set {setLog.setNumber}</p>
                    <p className="mt-1 text-sm leading-6 text-muted md:text-base">
                      Effort {setLog.rpe ?? "-"} / 10
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xl font-semibold text-main md:text-2xl">
                      {setLog.weightKg} kg x {setLog.reps}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <div className="surface-row p-4">
                <p className="text-base leading-7 text-muted">No working sets logged yet.</p>
              </div>
            )}
          </div>
        </Card>

        <div className="space-y-4">
          <Card
            className="p-5"
            title="Move through the workout"
            subtitle="Go back, move forward, or finish when you reach the last exercise."
            titleClassName="text-xl md:text-2xl"
            subtitleClassName="text-base leading-7"
          >
            <div className="grid grid-cols-2 gap-3">
              {currentIndex > 0 ? (
                <Link
                  href={`/workout/${dayPlan.id}/run?ex=${currentIndex - 1}`}
                  prefetch={false}
                  className="btn-secondary px-4 py-3 text-base"
                >
                  Previous
                </Link>
              ) : (
                <span className="btn-secondary pointer-events-none px-4 py-3 text-base opacity-50">Previous</span>
              )}
              {currentIndex < session.sessionExercises.length - 1 ? (
                <Link
                  href={`/workout/${dayPlan.id}/run?ex=${currentIndex + 1}`}
                  prefetch={false}
                  className="btn-primary px-4 py-3 text-base"
                >
                  Next exercise
                </Link>
              ) : (
                <form action={completeSessionAction}>
                  <input type="hidden" name="dayPlanId" value={dayPlan.id} />
                  <PendingSubmitButton
                    idleLabel="Finish session"
                    pendingLabel="Finishing session..."
                    className="btn-positive w-full px-4 py-3 text-base"
                  />
                </form>
              )}
            </div>
            <Link
              href={`/workout/${dayPlan.id}`}
              prefetch={false}
              className="mt-4 inline-flex text-base text-teal-100 underline"
            >
              Back to session builder
            </Link>
          </Card>

          <Card
            className="p-5"
            title="Pain check-in"
            subtitle="Only use this if something hurts or feels off."
            titleClassName="text-xl md:text-2xl"
            subtitleClassName="text-base leading-7"
          >
            <form action={painAction} className="space-y-4">
              <input type="hidden" name="dayPlanId" value={dayPlan.id} />
              <input type="hidden" name="workoutSessionId" value={session.id} />
              <input type="hidden" name="sessionExerciseId" value={currentExercise.id} />
              <label className="block">
                <span className="mb-2 block text-sm font-semibold text-main md:text-base">Pain level (0 to 10)</span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  name="severity"
                  placeholder="0 = none, 10 = severe"
                  className="w-full px-4 py-4 text-lg"
                  required
                />
              </label>
              <input
                name="location"
                placeholder="Where did you feel it? (optional)"
                className="w-full px-4 py-4 text-base"
              />
              <details className="panel-soft p-4">
                <summary className="cursor-pointer text-base font-medium text-soft">Add more details</summary>
                <div className="mt-3 space-y-2">
                  <select name="painType" className="w-full px-4 py-4 text-base">
                    <option value="other">General discomfort</option>
                    <option value="sharp">Sharp</option>
                    <option value="dull">Dull</option>
                    <option value="radiating">Radiating</option>
                    <option value="aching">Aching</option>
                    <option value="stiffness">Stiffness</option>
                  </select>
                  <input name="whenOccurred" placeholder="When did it happen?" className="w-full px-4 py-4 text-base" />
                  <input
                    name="aggravatingMovement"
                    placeholder="What movement made it worse?"
                    className="w-full px-4 py-4 text-base"
                  />
                  <textarea
                    name="notes"
                    rows={3}
                    placeholder="Anything else you want to note"
                    className="w-full px-4 py-4 text-base leading-7"
                  />
                </div>
              </details>
              <PendingSubmitButton
                idleLabel="Save pain check-in"
                pendingLabel="Saving pain check..."
                className="btn-warning w-full px-4 py-3 text-base"
              />
              <FormPendingHint
                pendingMessage="Recording symptoms and generating conservative safety guidance."
                className="text-sm text-muted"
              />
            </form>
            {latestPain ? (
              <div className="callout-warning mt-4 text-base leading-7">
                <p className="font-semibold text-main">Latest safety guidance</p>
                <p className="mt-2">{latestPain.escalationGuidance}</p>
              </div>
            ) : null}
          </Card>
        </div>
      </div>
    </main>
  );
}
