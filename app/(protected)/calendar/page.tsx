import Link from "next/link";
import { startOfDay, subDays } from "date-fns";
import { Card } from "@/components/Card";
import { RegenWeekControl } from "@/components/RegenWeekControl";
import { requireUser } from "@/lib/auth";
import { getWeekRegenerationUsage } from "@/lib/calendar/regeneration";
import { prisma } from "@/lib/prisma";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const streakParam = typeof params.streak === "string" ? Number(params.streak) : Number.NaN;
  const streakValue = Number.isFinite(streakParam) ? streakParam : null;
  const today = startOfDay(new Date());
  const [currentWeek, regenerationUsage] = await Promise.all([
    prisma.calendarWeek.findFirst({
      where: {
        userId: user.id,
        startDate: {
          lte: today,
          gte: subDays(today, 6),
        },
      },
      include: {
        dayPlans: {
          orderBy: { dayOfWeek: "asc" },
        },
      },
      orderBy: {
        startDate: "desc",
      },
    }),
    getWeekRegenerationUsage(user.id),
  ]);

  const fallbackWeek = !currentWeek
    ? await prisma.calendarWeek.findFirst({
        where: { userId: user.id },
        include: { dayPlans: { orderBy: { dayOfWeek: "asc" } } },
        orderBy: { startDate: "desc" },
      })
    : null;

  const week = currentWeek ?? fallbackWeek;
  const todayPlan = week?.dayPlans.find((dayPlan) => startOfDay(dayPlan.date).getTime() === today.getTime()) ?? null;
  const nextTrainingDay =
    week?.dayPlans.find(
      (dayPlan) => !dayPlan.isRestDay && startOfDay(dayPlan.date).getTime() >= today.getTime(),
    ) ??
    week?.dayPlans.find((dayPlan) => !dayPlan.isRestDay) ??
    null;
  const todaySession =
    todayPlan && !todayPlan.isRestDay
      ? await prisma.workoutSession.findFirst({
          where: {
            userId: user.id,
            calendarDayPlanId: todayPlan.id,
          },
          select: { id: true },
        })
      : null;
  const trainingDays = week?.dayPlans.filter((dayPlan) => !dayPlan.isRestDay) ?? [];
  const recoveryDays = week?.dayPlans.filter((dayPlan) => dayPlan.isRestDay) ?? [];
  const averageSessionMinutes =
    trainingDays.length > 0
      ? Math.round(
          trainingDays.reduce((total, dayPlan) => total + (dayPlan.durationMinutes ?? 0), 0) / trainingDays.length,
        )
      : null;
  const primaryFocus = (() => {
    const focusCounts = new Map<string, number>();
    for (const dayPlan of trainingDays) {
      const focus = dayPlan.focus?.trim();
      if (!focus) {
        continue;
      }
      focusCounts.set(focus, (focusCounts.get(focus) ?? 0) + 1);
    }
    const ranked = Array.from(focusCounts.entries()).sort((a, b) => b[1] - a[1]);
    return ranked[0]?.[0] ?? null;
  })();

  return (
    <main className="space-y-4">
      <Card
        title="Weekly Training Calendar"
        subtitle="Review your week, open a day, tune the session if needed, then start training."
      >
        {streakValue !== null ? (
          <p className="mb-3 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
            Workout complete. Current streak: {streakValue} day{streakValue === 1 ? "" : "s"}.
          </p>
        ) : null}
        {todayPlan && !todayPlan.isRestDay ? (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3 py-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">Today&apos;s main action</p>
              <p className="text-sm font-medium text-teal-900">
                {todayPlan.splitLabel ?? "Workout"} | {todayPlan.durationMinutes ?? 45} min
              </p>
            </div>
            {todayPlan.sessionStatus === "COMPLETED" ? (
              <span className="rounded-md bg-emerald-600 px-3 py-2 text-sm font-medium text-white">Completed today</span>
            ) : (
              <Link
                href={`/workout/${todayPlan.id}/run`}
                prefetch={false}
                className="rounded-md bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                {todaySession ? "Continue Today's Workout" : "Start Today's Workout"}
              </Link>
            )}
          </div>
        ) : todayPlan?.isRestDay ? (
          <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-700">
            <p className="font-medium text-slate-900">Today is a recovery day.</p>
            {nextTrainingDay ? (
              <p className="mt-1">
                Next workout: {formatDate(nextTrainingDay.date)} ({nextTrainingDay.splitLabel ?? "Session"}).
              </p>
            ) : null}
          </div>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600">
            Week start: {week ? formatDate(week.startDate) : "Not generated yet"}
          </p>
          <RegenWeekControl
            hasExistingWeek={Boolean(currentWeek)}
            initialLimit={regenerationUsage.limit}
            initialUsed={regenerationUsage.used}
            initialRemaining={regenerationUsage.remaining}
          />
        </div>
        {week ? (
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-slate-100 px-2 py-1 text-slate-700">
              {trainingDays.length} training day{trainingDays.length === 1 ? "" : "s"}
            </span>
            <span className="rounded-full bg-slate-100 px-2 py-1 text-slate-700">
              {recoveryDays.length} recovery day{recoveryDays.length === 1 ? "" : "s"}
            </span>
            {averageSessionMinutes ? (
              <span className="rounded-full bg-slate-100 px-2 py-1 text-slate-700">
                ~{averageSessionMinutes} min/session
              </span>
            ) : null}
            {primaryFocus ? (
              <span className="rounded-full bg-teal-100 px-2 py-1 text-teal-900">Focus: {primaryFocus}</span>
            ) : null}
          </div>
        ) : null}
      </Card>

      {week ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {week.dayPlans.map((dayPlan) => (
            <Card key={dayPlan.id} className={dayPlan.isRestDay ? "bg-slate-50" : ""}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-slate-900">{formatDate(dayPlan.date)}</p>
                  <p className="text-sm text-slate-600">{dayPlan.splitLabel ?? "Session"}</p>
                  <p className="mt-1 text-xs text-slate-500">{dayPlan.focus}</p>
                  <p className="mt-2">
                    <span
                      className={`rounded-full px-2 py-1 text-[11px] font-medium ${
                        dayPlan.sessionStatus === "COMPLETED"
                          ? "bg-emerald-100 text-emerald-800"
                          : dayPlan.sessionStatus === "SKIPPED"
                            ? "bg-rose-100 text-rose-800"
                            : "bg-slate-100 text-slate-700"
                      }`}
                    >
                      {dayPlan.sessionStatus === "PLANNED"
                        ? "Planned"
                        : dayPlan.sessionStatus === "COMPLETED"
                          ? "Completed"
                          : "Skipped"}
                    </span>
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-700">
                  {dayPlan.durationMinutes} min
                </span>
              </div>
              <div className="mt-3">
                {dayPlan.isRestDay ? (
                  <p className="text-sm text-slate-600">Recovery day.</p>
                ) : (
                  <Link
                    href={`/workout/${dayPlan.id}`}
                    prefetch={false}
                    className="inline-flex rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white"
                  >
                    Open Session
                  </Link>
                )}
              </div>
            </Card>
          ))}
        </div>
      ) : (
        <Card>
          <p className="text-sm text-slate-700">
            No calendar yet. Go to{" "}
            <Link href="/onboarding" prefetch={false} className="font-medium text-teal-800 underline">
              Onboarding
            </Link>{" "}
            to create a plan.
          </p>
        </Card>
      )}
    </main>
  );
}
