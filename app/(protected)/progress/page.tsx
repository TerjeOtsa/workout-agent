import { revalidatePath } from "next/cache";
import { Card } from "@/components/Card";
import { GlossaryFab, type GlossaryEntry } from "@/components/GlossaryFab";
import { agentOrchestrator } from "@/lib/agents/orchestrator";
import { requireUser } from "@/lib/auth";
import { computeWeeklyVolume } from "@/lib/overload/e1rm";
import { prisma } from "@/lib/prisma";
import { cn, formatDate } from "@/lib/utils";
import { getExerciseE1rmTrend } from "@/lib/workouts/sessionService";

async function logBodyweightAction(formData: FormData) {
  "use server";
  const user = await requireUser();
  const weightKg = Number(formData.get("weightKg"));
  if (!Number.isFinite(weightKg) || weightKg <= 0) {
    return;
  }
  await prisma.bodyweightLog.create({
    data: {
      userId: user.id,
      date: new Date(),
      weightKg,
    },
  });
  revalidatePath("/progress");
  revalidatePath("/nutrition");
}

function getAdherenceStatus(percent: number) {
  if (percent >= 85) return "Strong consistency";
  if (percent >= 65) return "Moderate consistency";
  return "Low consistency";
}

function getFatigueStatus(value: number) {
  if (value <= 4) return "Low fatigue";
  if (value <= 7) return "Manageable fatigue";
  return "High fatigue";
}

function getBodyweightStatus(delta: number) {
  if (delta > 0.3) return "Trending up";
  if (delta < -0.3) return "Trending down";
  return "Mostly stable";
}

function getActionLabel(action: string) {
  if (action === "increase") return "Add load";
  if (action === "hold") return "Hold";
  if (action === "decrease") return "Reduce";
  if (action === "deload") return "Deload";
  return action;
}

function getActionClass(action: string) {
  if (action === "increase") return "bg-emerald-100 text-emerald-800";
  if (action === "hold") return "bg-slate-200 text-slate-800";
  if (action === "decrease") return "bg-amber-100 text-amber-800";
  if (action === "deload") return "bg-rose-100 text-rose-800";
  return "bg-slate-200 text-slate-800";
}

function getConfidenceClass(confidenceBand: "low" | "medium" | "high") {
  if (confidenceBand === "high") return "bg-emerald-100 text-emerald-800";
  if (confidenceBand === "medium") return "bg-amber-100 text-amber-800";
  return "bg-rose-100 text-rose-800";
}

const glossaryEntries: GlossaryEntry[] = [
  {
    term: "Adherence",
    meaning: "How closely you complete planned sets and sessions.",
    whyItMatters: "Progressive overload only works if training is consistent.",
  },
  {
    term: "Fatigue Signal",
    meaning: "A trend score from your recent sessions that estimates overall training stress.",
    whyItMatters: "High fatigue means recovery may be falling behind and loads should be conservative.",
  },
  {
    term: "Bodyweight Delta",
    meaning: "The change in your bodyweight across recent logs.",
    whyItMatters: "It helps confirm whether nutrition and training are matching your goal direction.",
  },
  {
    term: "Progressive Overload Target",
    meaning: "Your recommended next-week load and set count for each exercise.",
    whyItMatters: "Small planned changes are safer and more effective than random increases.",
  },
  {
    term: "e1RM",
    meaning: "Estimated one-rep max from your working sets (not a true max test).",
    whyItMatters: "It shows strength trend over time without needing maximal attempts.",
  },
  {
    term: "Volume",
    meaning: "Total work done: sets x reps x weight.",
    whyItMatters: "Volume helps drive adaptation and shows where training stress is concentrated.",
  },
  {
    term: "Action: Add / Hold / Reduce / Deload",
    meaning: "Coach decision from performance, RPE, adherence, and pain context.",
    whyItMatters: "This controls weekly progression while reducing injury risk.",
  },
  {
    term: "Confidence Coach",
    meaning: "A score showing how reliable each overload recommendation is based on data quality and recency.",
    whyItMatters: "Low confidence means you should answer clarifying questions before changing load aggressively.",
  },
  {
    term: "RPE",
    meaning: "Rate of Perceived Exertion from 1-10, where 10 is maximal effort.",
    whyItMatters: "RPE helps auto-regulate load when recovery varies week to week.",
  },
];

export default async function ProgressPage() {
  const user = await requireUser();
  const [overload, analytics, e1rmTrend, bodyweightLogs, setLogs] = await Promise.all([
    agentOrchestrator.runProgressiveOverload(user.id),
    agentOrchestrator.runAnalytics(user.id),
    getExerciseE1rmTrend(user.id),
    prisma.bodyweightLog.findMany({
      where: { userId: user.id },
      orderBy: { date: "desc" },
      take: 20,
    }),
    prisma.setLog.findMany({
      where: {
        sessionExercise: {
          workoutSession: {
            userId: user.id,
          },
        },
      },
      include: {
        sessionExercise: {
          include: {
            exercise: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 120,
    }),
  ]);

  const weeklyVolumeByMuscle = computeWeeklyVolume(
    setLogs.map((setLog) => ({
      muscleGroup: setLog.sessionExercise.exercise.muscleGroup,
      weightKg: setLog.weightKg,
      reps: setLog.reps,
    })),
  );

  const adherencePercent = Math.round(analytics.adherenceTrend * 100);
  const volumeEntries = Object.entries(weeklyVolumeByMuscle).sort((a, b) => b[1] - a[1]);
  const maxVolume = volumeEntries[0]?.[1] ?? 1;

  const trendByExercise = new Map<
    string,
    {
      first: number;
      latest: number;
      latestDate: Date;
      latestVolume: number;
    }
  >();
  for (const point of e1rmTrend) {
    const existing = trendByExercise.get(point.exerciseName);
    if (!existing) {
      trendByExercise.set(point.exerciseName, {
        first: point.e1rm,
        latest: point.e1rm,
        latestDate: point.date,
        latestVolume: point.volume,
      });
      continue;
    }
    trendByExercise.set(point.exerciseName, {
      first: existing.first,
      latest: point.e1rm,
      latestDate: point.date,
      latestVolume: point.volume,
    });
  }

  const exerciseSummaries = Array.from(trendByExercise.entries())
    .map(([exerciseName, summary]) => ({
      exerciseName,
      latestE1rm: summary.latest,
      deltaE1rm: summary.latest - summary.first,
      latestDate: summary.latestDate,
      latestVolume: summary.latestVolume,
    }))
    .sort((a, b) => b.latestDate.getTime() - a.latestDate.getTime())
    .slice(0, 10);

  const priorities: string[] = [];
  if (adherencePercent < 70) {
    priorities.push("Aim to complete at least 70% of planned sessions and sets this week.");
  }
  if (analytics.fatigueTrend > 7) {
    priorities.push("Fatigue is high. Favor sleep, reduce non-essential volume, and keep RPE conservative.");
  }
  if (overload.recommendations.some((rec) => rec.action === "decrease" || rec.action === "deload")) {
    priorities.push("Several lifts need conservative loading. Prioritize quality reps and pain-free execution.");
  }
  if (priorities.length === 0) {
    priorities.push("Current signals look stable. Keep execution quality high and progress loads gradually.");
  }

  const lowConfidenceQuestions = Array.from(
    new Set(
      overload.recommendations
        .filter((recommendation) => recommendation.confidenceBand === "low")
        .flatMap((recommendation) => recommendation.clarifyingQuestions ?? []),
    ),
  ).slice(0, 8);

  return (
    <main className="space-y-4 pb-16">
      <Card
        title="Progress Dashboard"
        subtitle="Simple view: check signals, follow next-week targets, and use trends to decide if training is working."
      >
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
          {priorities.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Card>

      <div className="grid gap-4 lg:grid-cols-4">
        <Card title="Adherence">
          <p className="text-2xl font-semibold text-slate-900">{adherencePercent}%</p>
          <p className="text-sm font-medium text-slate-700">{getAdherenceStatus(adherencePercent)}</p>
          <p className="text-xs text-slate-600">Higher adherence usually means more predictable progress.</p>
        </Card>
        <Card title="Fatigue Signal">
          <p className="text-2xl font-semibold text-slate-900">{analytics.fatigueTrend.toFixed(1)}</p>
          <p className="text-sm font-medium text-slate-700">{getFatigueStatus(analytics.fatigueTrend)}</p>
          <p className="text-xs text-slate-600">If this rises too much, use deloads and lighter progressions.</p>
        </Card>
        <Card title="Bodyweight Delta">
          <p className="text-2xl font-semibold text-slate-900">{analytics.bodyweightDelta.toFixed(1)} kg</p>
          <p className="text-sm font-medium text-slate-700">{getBodyweightStatus(analytics.bodyweightDelta)}</p>
          <p className="text-xs text-slate-600">Match this trend with your goal: cut, maintain, or gain.</p>
        </Card>
        <Card title="Workout Streak">
          <p className="text-2xl font-semibold text-slate-900">{user.workoutStreakCount}</p>
          <p className="text-sm font-medium text-slate-700">Best {user.workoutStreakBest}</p>
          <p className="text-xs text-slate-600">Increments when you finish a workout session.</p>
        </Card>
      </div>

      <Card title="Next Week Targets" subtitle="These are your recommended changes for the next training week.">
        {overload.readinessMessage ? (
          <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
            {overload.readinessMessage}
          </div>
        ) : null}
        <div className="mb-3 rounded-md bg-slate-100 p-2 text-xs text-slate-700">
          <p>
            Add load = increase weight modestly. Hold = repeat current load. Reduce = small reduction. Deload =
            planned easier week to recover.
          </p>
        </div>
        {lowConfidenceQuestions.length > 0 ? (
          <div className="mb-3 rounded-md border border-amber-200 bg-amber-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
              More Context Needed Before Progressing
            </p>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-xs text-amber-900">
              {lowConfidenceQuestions.map((question) => (
                <li key={question}>{question}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="text-left text-slate-700">
              <tr>
                <th className="px-2 py-1">Exercise</th>
                <th className="px-2 py-1">Current Top Load</th>
                <th className="px-2 py-1">Next Week Target</th>
                <th className="px-2 py-1">Coach Decision</th>
                <th className="px-2 py-1">Confidence</th>
                <th className="px-2 py-1">Why</th>
              </tr>
            </thead>
            <tbody>
              {overload.recommendations.length > 0 ? (
                overload.recommendations.map((rec) => (
                  <tr key={rec.exerciseName} className="border-t border-slate-200">
                    <td className="px-2 py-2 font-medium text-slate-900">{rec.exerciseName}</td>
                    <td className="px-2 py-2 text-slate-800">{rec.currentLoadKg.toFixed(1)} kg</td>
                    <td className="px-2 py-2 text-slate-800">
                      {rec.nextLoadKg.toFixed(1)} kg and {rec.nextSets} sets
                    </td>
                    <td className="px-2 py-2">
                      <span
                        className={cn(
                          "inline-flex rounded-full px-2 py-1 text-xs font-semibold",
                          getActionClass(rec.action),
                        )}
                      >
                        {getActionLabel(rec.action)}
                      </span>
                    </td>
                    <td className="px-2 py-2">
                      <div className="space-y-1">
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2 py-1 text-[11px] font-semibold capitalize",
                            getConfidenceClass(rec.confidenceBand),
                          )}
                        >
                          {rec.confidenceBand} {Math.round(rec.confidenceScore * 100)}%
                        </span>
                        <div className="h-2 w-24 rounded bg-slate-200">
                          <div
                            className={cn(
                              "h-2 rounded",
                              rec.confidenceBand === "high"
                                ? "bg-emerald-600"
                                : rec.confidenceBand === "medium"
                                  ? "bg-amber-500"
                                  : "bg-rose-500",
                            )}
                            style={{ width: `${Math.min(100, Math.max(6, Math.round(rec.confidenceScore * 100)))}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-2 text-xs text-slate-700">
                      <p>{rec.reason}</p>
                      {rec.confidenceBand === "low" && rec.clarifyingQuestions && rec.clarifyingQuestions.length > 0 ? (
                        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-amber-900">
                          {rec.clarifyingQuestions.map((question) => (
                            <li key={`${rec.exerciseName}-${question}`}>{question}</li>
                          ))}
                        </ul>
                      ) : null}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td className="px-2 py-2 text-slate-600" colSpan={6}>
                    {overload.readinessMessage ?? "No recommendation data yet. Log a few sessions with sets and RPE first."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Strength Trend (e1RM)" subtitle="Latest estimate per exercise and how it changed from your first logged value.">
          <div className="space-y-2">
            {exerciseSummaries.length > 0 ? (
              exerciseSummaries.map((item) => (
                <div key={item.exerciseName} className="rounded-md border border-slate-200 p-2">
                  <p className="text-sm font-medium text-slate-900">{item.exerciseName}</p>
                  <p className="text-xs text-slate-700">
                    Latest: {item.latestE1rm.toFixed(1)} kg | Change: {item.deltaE1rm >= 0 ? "+" : ""}
                    {item.deltaE1rm.toFixed(1)} kg | Last update: {formatDate(item.latestDate)}
                  </p>
                  <p className="text-xs text-slate-600">Latest session volume: {item.latestVolume.toFixed(0)}</p>
                </div>
              ))
            ) : (
              <p className="text-sm text-slate-600">No e1RM trend yet. Start logging working sets.</p>
            )}
          </div>
        </Card>

        <Card title="Bodyweight and Training Volume" subtitle="Track bodyweight regularly and monitor where your weekly work is going.">
          <form action={logBodyweightAction} className="mb-3 flex gap-2">
            <input
              type="number"
              step="0.1"
              min={1}
              name="weightKg"
              placeholder="Log bodyweight (kg)"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              required
            />
            <button type="submit" className="rounded-md bg-slate-900 px-3 py-2 text-sm text-white">
              Save
            </button>
          </form>

          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-600">Weekly Volume by Muscle</p>
            {volumeEntries.length > 0 ? (
              volumeEntries.map(([muscle, volume]) => (
                <div key={muscle}>
                  <div className="mb-1 flex items-center justify-between text-xs text-slate-700">
                    <span className="capitalize">{muscle.replaceAll("_", " ")}</span>
                    <span>{volume.toFixed(0)}</span>
                  </div>
                  <div className="h-2 rounded bg-slate-200">
                    <div
                      className="h-2 rounded bg-teal-700"
                      style={{
                        width: `${Math.min(100, (volume / maxVolume) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              ))
            ) : (
              <p className="text-sm text-slate-600">No volume data yet.</p>
            )}
          </div>

          <div className="mt-4">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-600">Recent Bodyweight Logs</p>
            <ul className="mt-2 space-y-1 text-sm text-slate-800">
              {bodyweightLogs.slice(0, 8).map((log) => (
                <li key={log.id} className="flex justify-between border-b border-slate-200 py-1">
                  <span>{formatDate(log.date)}</span>
                  <span>{log.weightKg.toFixed(1)} kg</span>
                </li>
              ))}
              {bodyweightLogs.length === 0 ? <li className="text-slate-600">No bodyweight logs yet.</li> : null}
            </ul>
          </div>
        </Card>
      </div>

      <GlossaryFab entries={glossaryEntries} />
    </main>
  );
}
