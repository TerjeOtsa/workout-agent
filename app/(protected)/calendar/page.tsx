import Link from "next/link";
import { startOfDay, subDays } from "date-fns";
import { Card } from "@/components/Card";
import { RegenWeekControl } from "@/components/RegenWeekControl";
import { TuneWeekControl } from "@/components/TuneWeekControl";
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
  const updated = typeof params.updated === "string" ? params.updated : null;
  const weekIdParam = typeof params.weekId === "string" ? params.weekId : null;
  const today = startOfDay(new Date());

  const [currentWeek, regenerationUsage] = await Promise.all([
    prisma.calendarWeek.findFirst({
      where: {
        userId: user.id,
        startDate: { lte: today, gte: subDays(today, 6) },
      },
      include: { dayPlans: { orderBy: { dayOfWeek: "asc" } } },
      orderBy: { startDate: "desc" },
    }),
    getWeekRegenerationUsage(user.id),
  ]);

  const week = weekIdParam
    ? await prisma.calendarWeek.findFirst({
        where: { id: weekIdParam, userId: user.id },
        include: { dayPlans: { orderBy: { dayOfWeek: "asc" } } },
      })
    : currentWeek ??
      (await prisma.calendarWeek.findFirst({
        where: { userId: user.id },
        include: { dayPlans: { orderBy: { dayOfWeek: "asc" } } },
        orderBy: { startDate: "desc" },
      }));

  const programWeeks = week?.programId
    ? await prisma.calendarWeek.findMany({
        where: { programId: week.programId },
        select: { id: true, weekNumber: true, startDate: true },
        orderBy: { weekNumber: "asc" },
      })
    : [];

  const currentWeekIndex = programWeeks.findIndex((item) => item.id === week?.id);
  const prevProgramWeek = currentWeekIndex > 0 ? programWeeks[currentWeekIndex - 1] : null;
  const nextProgramWeek =
    currentWeekIndex >= 0 && currentWeekIndex < programWeeks.length - 1
      ? programWeeks[currentWeekIndex + 1]
      : null;

  const todayPlan =
    week?.dayPlans.find((dayPlan) => startOfDay(dayPlan.date).getTime() === today.getTime()) ?? null;
  const nextTrainingDay =
    week?.dayPlans.find((dayPlan) => !dayPlan.isRestDay && startOfDay(dayPlan.date).getTime() >= today.getTime()) ??
    week?.dayPlans.find((dayPlan) => !dayPlan.isRestDay) ??
    null;
  const todaySession =
    todayPlan && !todayPlan.isRestDay
      ? await prisma.workoutSession.findFirst({
          where: { userId: user.id, calendarDayPlanId: todayPlan.id },
          select: { id: true },
        })
      : null;

  const trainingDays = week?.dayPlans.filter((dayPlan) => !dayPlan.isRestDay) ?? [];
  const recoveryDays = week?.dayPlans.filter((dayPlan) => dayPlan.isRestDay) ?? [];
  const averageSessionMinutes =
    trainingDays.length > 0
      ? Math.round(
          trainingDays.reduce((total, dayPlan) => total + (dayPlan.durationMinutes ?? 0), 0) /
            trainingDays.length,
        )
      : null;
  const primaryFocus = (() => {
    const counts = new Map<string, number>();
    for (const dayPlan of trainingDays) {
      const focus = dayPlan.focus?.trim();
      if (focus) counts.set(focus, (counts.get(focus) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((left, right) => right[1] - left[1])[0]?.[0] ?? null;
  })();

  const programLabel =
    programWeeks.length > 1 && week?.weekNumber ? `Week ${week.weekNumber} of ${programWeeks.length}` : null;

  return (
    <main className="space-y-4">
      <Card
        title={programLabel ?? "This Week"}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {programWeeks.length > 1 ? (
              <div className="flex items-center gap-1">
                {prevProgramWeek ? (
                  <Link
                    href={`/calendar?weekId=${prevProgramWeek.id}`}
                    prefetch={false}
                    className="btn-secondary px-3 py-2 text-sm"
                  >
                    Prev
                  </Link>
                ) : (
                  <span className="btn-secondary cursor-not-allowed px-3 py-2 text-sm opacity-40">Prev</span>
                )}
                <div className="flex items-center gap-1 px-1">
                  {programWeeks.map((programWeek) => (
                    <Link
                      key={programWeek.id}
                      href={`/calendar?weekId=${programWeek.id}`}
                      prefetch={false}
                      className={`block h-2 w-2 rounded-full transition-colors ${
                        programWeek.id === week?.id ? "bg-teal-600" : "bg-slate-300 hover:bg-slate-400"
                      }`}
                      title={`Week ${programWeek.weekNumber ?? "?"}`}
                    />
                  ))}
                </div>
                {nextProgramWeek ? (
                  <Link
                    href={`/calendar?weekId=${nextProgramWeek.id}`}
                    prefetch={false}
                    className="btn-secondary px-3 py-2 text-sm"
                  >
                    Next
                  </Link>
                ) : (
                  <span className="btn-secondary cursor-not-allowed px-3 py-2 text-sm opacity-40">Next</span>
                )}
              </div>
            ) : null}
            <RegenWeekControl
              hasExistingWeek={Boolean(currentWeek)}
              initialLimit={regenerationUsage.limit}
              initialUsed={regenerationUsage.used}
              initialRemaining={regenerationUsage.remaining}
            />
          </div>
        }
      >
        {streakValue !== null ? (
          <p className="callout-success mb-3 text-sm">
            Workout complete. Streak: {streakValue} day{streakValue === 1 ? "" : "s"}.
          </p>
        ) : null}
        {updated ? <p className="callout-success mb-3 text-sm">Week updated.</p> : null}

        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.55fr)_300px]">
          <div>
            {todayPlan && !todayPlan.isRestDay ? (
              <div className="panel-soft-strong flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="section-kicker">Today</p>
                  <p className="mt-1 text-base font-semibold text-main">
                    {todayPlan.splitLabel ?? "Workout"} - {todayPlan.durationMinutes ?? 45} min
                  </p>
                  <p className="mt-0.5 text-sm text-muted">{todayPlan.focus ?? "Main session"}</p>
                </div>
                {todayPlan.sessionStatus === "COMPLETED" ? (
                  <span className="chip chip-accent">Done</span>
                ) : (
                  <Link
                    href={`/workout/${todayPlan.id}/run`}
                    prefetch={false}
                    className="btn-positive px-4 py-2.5 text-sm"
                  >
                    {todaySession ? "Continue" : "Start workout"}
                  </Link>
                )}
              </div>
            ) : todayPlan?.isRestDay ? (
              <div className="panel-soft p-4">
                <p className="section-kicker">Rest day</p>
                {nextTrainingDay ? (
                  <p className="mt-1 text-sm text-muted">
                    Next: {formatDate(nextTrainingDay.date)} - {nextTrainingDay.splitLabel ?? "Session"}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="panel-soft p-4">
                <p className="text-sm text-muted">No week yet. Build one in Workout Planner.</p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
            <div className="surface-row p-3">
              <p className="section-kicker">Starts</p>
              <p className="mt-1 text-sm font-semibold text-main">{week ? formatDate(week.startDate) : "-"}</p>
            </div>
            <div className="surface-row p-3">
              <p className="section-kicker">Days</p>
              <p className="mt-1 text-sm font-semibold text-main">
                {trainingDays.length} training - {recoveryDays.length} rest
              </p>
            </div>
            <div className="surface-row p-3">
              <p className="section-kicker">Avg. session</p>
              <p className="mt-1 text-sm font-semibold text-main">
                {averageSessionMinutes ? `~${averageSessionMinutes} min` : "-"}
              </p>
            </div>
            <div className="surface-row p-3">
              <p className="section-kicker">Focus</p>
              <p className="mt-1 text-sm font-semibold text-main">{primaryFocus ?? "Mixed"}</p>
            </div>
          </div>
        </div>
      </Card>

      {week ? (
        <Card
          title="Adjust this week"
          subtitle="Tell the coach what you want more or less of. Unstarted sessions will update together."
        >
          <TuneWeekControl weekId={week.id} />
        </Card>
      ) : null}

      {week ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {week.dayPlans.map((dayPlan) => {
            const isToday = startOfDay(dayPlan.date).getTime() === today.getTime();
            return (
              <Card key={dayPlan.id} className={dayPlan.isRestDay ? "bg-slate-50" : ""}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="section-kicker">{isToday ? "Today" : formatDate(dayPlan.date)}</p>
                    <p className="mt-1 text-base font-semibold text-main">
                      {dayPlan.splitLabel ?? (dayPlan.isRestDay ? "Rest" : "Session")}
                    </p>
                    {!dayPlan.isRestDay && dayPlan.focus ? (
                      <p className="mt-0.5 text-sm text-muted">{dayPlan.focus}</p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-2">
                    {!dayPlan.isRestDay && dayPlan.durationMinutes ? (
                      <span className="chip">{dayPlan.durationMinutes} min</span>
                    ) : null}
                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                        dayPlan.sessionStatus === "COMPLETED"
                          ? "bg-emerald-100 text-emerald-700"
                          : dayPlan.sessionStatus === "SKIPPED"
                            ? "bg-rose-100 text-rose-700"
                            : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {dayPlan.sessionStatus === "PLANNED"
                        ? "Planned"
                        : dayPlan.sessionStatus === "COMPLETED"
                          ? "Done"
                          : "Skipped"}
                    </span>
                  </div>
                </div>

                {!dayPlan.isRestDay ? (
                  <div className="mt-3">
                    <Link
                      href={`/workout/${dayPlan.id}`}
                      prefetch={false}
                      className="btn-secondary w-full text-sm"
                    >
                      Open session
                    </Link>
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>
      ) : (
        <Card title="No calendar yet">
          <Link href="/onboarding" prefetch={false} className="btn-primary">
            Open Workout Planner
          </Link>
        </Card>
      )}
    </main>
  );
}
