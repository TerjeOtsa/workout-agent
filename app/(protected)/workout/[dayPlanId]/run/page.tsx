import Link from "next/link";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { Card } from "@/components/Card";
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

  const session = (await findWorkoutSessionForDayPlan(user.id, dayPlan.id)) ?? (await startWorkoutSessionForDayPlan(user.id, dayPlan.id));
  if (!session || session.sessionExercises.length === 0) {
    return (
      <main className="space-y-4">
        <Card title="No Exercises Ready">
          <p className="text-sm text-slate-600">No exercises are available in this session yet.</p>
          <Link
            href={`/workout/${dayPlan.id}`}
            prefetch={false}
            className="mt-3 inline-flex rounded-md bg-slate-900 px-3 py-2 text-sm text-white"
          >
            Back to Session Builder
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

  return (
    <main className="space-y-4">
      {showReward ? (
        <Card className="border-emerald-300 bg-gradient-to-r from-emerald-100 to-teal-100">
          <div className="flex items-start gap-3">
            <div className="rounded-full bg-emerald-600 p-2 text-white">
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
              <p className="text-sm font-semibold text-emerald-900">Progressive overload hit</p>
              <p className="text-sm text-emerald-800">
                Nice work. {rewardExercise} improved by{" "}
                {Number.isFinite(rewardGain) ? `${rewardGain.toFixed(1)}%` : "a new best"} in weight x reps.
              </p>
            </div>
          </div>
        </Card>
      ) : null}
      <Card
        title={`Exercise ${currentIndex + 1} of ${session.sessionExercises.length}`}
        subtitle={`${dayPlan.splitLabel ?? "Session"} | ${currentExercise.exercise.name}`}
      >
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-md bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-wide text-slate-500">Best Previous Set</p>
            {currentRecord ? (
              <>
                <p className="mt-1 text-sm text-slate-800">
                  Heaviest set: {currentRecord.heaviestSet.weightKg} kg x {currentRecord.heaviestSet.reps}
                </p>
                <p className="text-xs text-slate-600">
                  Estimated max (e1RM): {currentRecord.bestE1rm.value.toFixed(1)} kg
                </p>
              </>
            ) : (
              <p className="mt-1 text-sm text-slate-600">No previous records for this lift.</p>
            )}
          </div>
          <div className="rounded-md bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-wide text-slate-500">Today&apos;s Target</p>
            <p className="mt-1 text-sm text-slate-800">
              {currentExercise.prescribedSets ?? 0} sets | {currentExercise.prescribedRepRange ?? "n/a"} reps
            </p>
            <p className="text-xs text-slate-600">Effort target: {currentExercise.prescribedRpe ?? "optional"}/10</p>
            {currentExercise.notes ? <p className="text-xs text-slate-600">{currentExercise.notes}</p> : null}
          </div>
          <div className="rounded-md bg-slate-50 p-3">
            <p className="text-xs uppercase tracking-wide text-slate-500">This Exercise Progress</p>
            <p className="mt-1 text-sm text-slate-800">
              Logged sets: {currentExercise.setLogs.length}/{currentExercise.prescribedSets ?? currentExercise.setLogs.length}
            </p>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <Card title="Log a Set">
          <form action={logSetAction} className="space-y-2">
            <input type="hidden" name="dayPlanId" value={dayPlan.id} />
            <input type="hidden" name="sessionExerciseId" value={currentExercise.id} />
            <input type="hidden" name="currentEx" value={currentIndex} />
            {nextExerciseIndex !== null ? <input type="hidden" name="nextEx" value={nextExerciseIndex} /> : null}
            <div className="grid gap-2 md:grid-cols-3">
              <input
                type="number"
                step="0.5"
                min={0}
                name="weightKg"
                placeholder="Weight (kg)"
                defaultValue={suggestedWeightKg ?? ""}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm"
                required
              />
              <input
                type="number"
                step="1"
                min={1}
                name="reps"
                placeholder="Reps"
                defaultValue={suggestedReps ?? ""}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm"
                required
              />
              <input
                type="number"
                step="0.5"
                min={1}
                max={10}
                name="rpe"
                placeholder="Effort 1-10 (optional)"
                defaultValue={suggestedEffort ?? ""}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white">
                Save Set
              </button>
              {hasNextExercise ? (
                <button
                  type="submit"
                  name="afterAction"
                  value="next"
                  className="rounded-md bg-teal-700 px-3 py-2 text-sm font-medium text-white"
                >
                  Save + Next Exercise
                </button>
              ) : null}
            </div>
          </form>

          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="text-left text-slate-500">
                <tr>
                  <th className="px-2 py-1">Set</th>
                  <th className="px-2 py-1">Weight</th>
                  <th className="px-2 py-1">Reps</th>
                  <th className="px-2 py-1">Effort</th>
                </tr>
              </thead>
              <tbody>
                {currentExercise.setLogs.length > 0 ? (
                  currentExercise.setLogs.map((setLog) => (
                    <tr key={setLog.id} className="border-t border-slate-100">
                      <td className="px-2 py-1">{setLog.setNumber}</td>
                      <td className="px-2 py-1">{setLog.weightKg}</td>
                      <td className="px-2 py-1">{setLog.reps}</td>
                      <td className="px-2 py-1">{setLog.rpe ?? "-"}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="px-2 py-2 text-slate-500" colSpan={4}>
                      No working sets logged yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-4">
          <Card title="Navigation">
            <div className="grid grid-cols-2 gap-2">
              {currentIndex > 0 ? (
                <Link
                  href={`/workout/${dayPlan.id}/run?ex=${currentIndex - 1}`}
                  prefetch={false}
                  className="rounded-md border border-slate-300 px-3 py-2 text-center text-sm text-slate-700"
                >
                  Previous
                </Link>
              ) : (
                <span className="rounded-md border border-slate-200 px-3 py-2 text-center text-sm text-slate-400">
                  Previous
                </span>
              )}
              {currentIndex < session.sessionExercises.length - 1 ? (
                <Link
                  href={`/workout/${dayPlan.id}/run?ex=${currentIndex + 1}`}
                  prefetch={false}
                  className="rounded-md bg-teal-700 px-3 py-2 text-center text-sm font-medium text-white"
                >
                  Next Exercise
                </Link>
              ) : (
                <form action={completeSessionAction}>
                  <input type="hidden" name="dayPlanId" value={dayPlan.id} />
                  <button type="submit" className="w-full rounded-md bg-emerald-600 px-3 py-2 text-sm font-semibold text-white">
                    Finish Session
                  </button>
                </form>
              )}
            </div>
            <Link
              href={`/workout/${dayPlan.id}`}
              prefetch={false}
              className="mt-2 block text-center text-xs text-slate-600 underline"
            >
              Back to Session Builder
            </Link>
          </Card>

          <Card title="Pain Check-In">
            <form action={painAction} className="space-y-2">
              <input type="hidden" name="dayPlanId" value={dayPlan.id} />
              <input type="hidden" name="workoutSessionId" value={session.id} />
              <input type="hidden" name="sessionExerciseId" value={currentExercise.id} />
              <label className="block">
                <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Pain severity first (0-10)
                </span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  name="severity"
                  placeholder="0 = none, 10 = severe"
                  className="w-full rounded-md border border-slate-300 px-2 py-2 text-sm"
                  required
                />
              </label>
              <input
                name="location"
                placeholder="Where did you feel it? (optional)"
                className="w-full rounded-md border border-slate-300 px-2 py-2 text-sm"
              />
              <details className="rounded-md border border-slate-200 bg-slate-50 px-2 py-2">
                <summary className="cursor-pointer text-xs font-medium text-slate-700">Add optional details</summary>
                <div className="mt-2 space-y-2">
                  <select name="painType" className="w-full rounded-md border border-slate-300 px-2 py-2 text-sm">
                    <option value="other">General discomfort</option>
                    <option value="sharp">Sharp</option>
                    <option value="dull">Dull</option>
                    <option value="radiating">Radiating</option>
                    <option value="aching">Aching</option>
                    <option value="stiffness">Stiffness</option>
                  </select>
                  <input
                    name="whenOccurred"
                    placeholder="When did it happen?"
                    className="w-full rounded-md border border-slate-300 px-2 py-2 text-sm"
                  />
                  <input
                    name="aggravatingMovement"
                    placeholder="What movement made it worse?"
                    className="w-full rounded-md border border-slate-300 px-2 py-2 text-sm"
                  />
                  <textarea
                    name="notes"
                    rows={2}
                    placeholder="Anything else you want to note"
                    className="w-full rounded-md border border-slate-300 px-2 py-2 text-sm"
                  />
                </div>
              </details>
              <button type="submit" className="w-full rounded-md bg-amber-700 px-3 py-2 text-sm text-white">
                Save Pain Check-In
              </button>
            </form>
            {latestPain ? (
              <div className="mt-2 rounded-md bg-amber-50 p-2 text-xs text-amber-900">
                <p className="font-medium">Latest safety guidance</p>
                <p>{latestPain.escalationGuidance}</p>
              </div>
            ) : null}
          </Card>
        </div>
      </div>
    </main>
  );
}
