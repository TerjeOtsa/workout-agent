import Link from "next/link";
import { startOfDay, subDays } from "date-fns";
import { AgentModeIndicator } from "@/components/AgentModeIndicator";
import { Card } from "@/components/Card";
import { RegenWeekControl } from "@/components/RegenWeekControl";
import { getAgentExecutionModeSummary } from "@/lib/agents/mode";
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
  const today = startOfDay(new Date());
  const modeSummary = getAgentExecutionModeSummary();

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
        title="This Week"
        subtitle="Pick a day and get to work."
        actions={
          <RegenWeekControl
            hasExistingWeek={Boolean(currentWeek)}
            initialLimit={regenerationUsage.limit}
            initialUsed={regenerationUsage.used}
            initialRemaining={regenerationUsage.remaining}
          />
        }
      >
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.55fr)_320px]">
          <div className="space-y-3">
            <AgentModeIndicator summary={modeSummary} />

            {streakValue !== null ? (
              <p className="callout-success text-sm">
                Workout complete. Current streak: {streakValue} day{streakValue === 1 ? "" : "s"}.
              </p>
            ) : null}
            {updated ? <p className="callout-info text-sm">Week updated. {modeSummary.title}</p> : null}

            {todayPlan && !todayPlan.isRestDay ? (
              <div className="panel-soft-strong flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="section-kicker">Today</p>
                  <p className="mt-1 text-base font-semibold text-main">
                    {todayPlan.splitLabel ?? "Workout"} | {todayPlan.durationMinutes ?? 45} min
                  </p>
                  <p className="mt-1 text-sm text-soft">{todayPlan.focus ?? "Main session"}</p>
                </div>
                {todayPlan.sessionStatus === "COMPLETED" ? (
                  <span className="chip chip-accent">Completed today</span>
                ) : (
                  <Link
                    href={`/workout/${todayPlan.id}/run`}
                    prefetch={false}
                    className="btn-positive px-4 py-2.5"
                  >
                    {todaySession ? "Continue workout" : "Start workout"}
                  </Link>
                )}
              </div>
            ) : todayPlan?.isRestDay ? (
              <div className="panel-soft p-4">
                <p className="section-kicker">Recovery day</p>
                <p className="mt-1 text-sm text-soft">Today is off. Recover, walk, or prep some food.</p>
                {nextTrainingDay ? (
                  <p className="mt-2 text-sm text-muted">
                    Next up: {formatDate(nextTrainingDay.date)} | {nextTrainingDay.splitLabel ?? "Session"}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="panel-soft p-4">
                <p className="text-sm text-muted">No week yet. Build one in Workout Planner.</p>
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <div className="surface-row p-3">
              <p className="section-kicker">Starts</p>
              <p className="mt-1 text-sm font-semibold text-main">{week ? formatDate(week.startDate) : "Not generated"}</p>
            </div>
            <div className="surface-row p-3">
              <p className="section-kicker">Days</p>
              <p className="mt-1 text-sm font-semibold text-main">
                {trainingDays.length} training / {recoveryDays.length} recovery
              </p>
            </div>
            <div className="surface-row p-3">
              <p className="section-kicker">Average time</p>
              <p className="mt-1 text-sm font-semibold text-main">
                {averageSessionMinutes ? `~${averageSessionMinutes} min` : "Not enough data"}
              </p>
            </div>
            <div className="surface-row p-3">
              <p className="section-kicker">Focus</p>
              <p className="mt-1 text-sm font-semibold text-main">{primaryFocus ?? "Mixed focus"}</p>
            </div>
          </div>
        </div>
      </Card>

      {week ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {week.dayPlans.map((dayPlan) => {
            const isToday = startOfDay(dayPlan.date).getTime() === today.getTime();
            return (
              <Card
                key={dayPlan.id}
                className={dayPlan.isRestDay ? "border-white/8 bg-[rgba(9,15,26,0.92)]" : ""}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="section-kicker">{isToday ? "Today" : formatDate(dayPlan.date)}</p>
                    <p className="mt-1 text-base font-semibold text-main">{dayPlan.splitLabel ?? "Session"}</p>
                    <p className="mt-1 text-sm text-muted">{dayPlan.focus ?? (dayPlan.isRestDay ? "Recovery day" : "Training session")}</p>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <span className="chip">{dayPlan.durationMinutes} min</span>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                        dayPlan.sessionStatus === "COMPLETED"
                          ? "bg-emerald-400/18 text-emerald-100"
                          : dayPlan.sessionStatus === "SKIPPED"
                            ? "bg-rose-400/18 text-rose-100"
                            : "bg-white/8 text-soft"
                      }`}
                    >
                      {dayPlan.sessionStatus === "PLANNED"
                        ? "Planned"
                        : dayPlan.sessionStatus === "COMPLETED"
                          ? "Completed"
                          : "Skipped"}
                    </span>
                  </div>
                </div>

                <div className="mt-4">
                  {dayPlan.isRestDay ? (
                    <p className="text-sm text-muted">Recovery day. No session to review.</p>
                  ) : (
                    <Link href={`/workout/${dayPlan.id}`} prefetch={false} className="btn-secondary w-full">
                      Open session
                    </Link>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card title="No calendar yet" subtitle="Start with your training goals so the app can generate a usable week.">
          <Link href="/onboarding" prefetch={false} className="btn-primary">
            Open Workout Planner
          </Link>
        </Card>
      )}
    </main>
  );
}
