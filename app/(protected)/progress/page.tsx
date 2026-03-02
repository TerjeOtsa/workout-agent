import { revalidatePath } from "next/cache";
import { Card } from "@/components/Card";
import { ExerciseProgressExplorer, type ExerciseProgressEntry } from "@/components/ExerciseProgressExplorer";
import { GlossaryFab, type GlossaryEntry } from "@/components/GlossaryFab";
import { agentOrchestrator } from "@/lib/agents/orchestrator";
import { requireUser } from "@/lib/auth";
import { computeWeeklyVolume } from "@/lib/overload/e1rm";
import { prisma } from "@/lib/prisma";
import { cn, formatDate } from "@/lib/utils";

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
  if (action === "increase") return "bg-emerald-400/18 text-emerald-100";
  if (action === "hold") return "bg-white/10 text-soft";
  if (action === "decrease") return "bg-amber-400/18 text-amber-100";
  if (action === "deload") return "bg-rose-400/18 text-rose-100";
  return "bg-white/10 text-soft";
}

function getConfidenceClass(confidenceBand: "low" | "medium" | "high") {
  if (confidenceBand === "high") return "bg-emerald-400/18 text-emerald-100";
  if (confidenceBand === "medium") return "bg-amber-400/18 text-amber-100";
  return "bg-rose-400/18 text-rose-100";
}

function mapMuscleGroupToBodyPart(muscleGroup: string) {
  if (muscleGroup === "chest") return "chest" as const;
  if (muscleGroup === "back") return "back" as const;
  if (muscleGroup === "shoulders") return "shoulders" as const;
  if (muscleGroup === "biceps" || muscleGroup === "triceps" || muscleGroup === "forearms") return "arms" as const;
  if (
    muscleGroup === "legs" ||
    muscleGroup === "hamstrings" ||
    muscleGroup === "glutes" ||
    muscleGroup === "calves" ||
    muscleGroup === "posterior_chain"
  ) {
    return "legs" as const;
  }
  return null;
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
    meaning: "Estimated one-rep max from your working sets, not a true max test.",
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
  const [overload, analytics, bodyweightLogs, recentSetLogs, progressSetLogs] = await Promise.all([
    agentOrchestrator.runProgressiveOverload(user.id),
    agentOrchestrator.runAnalytics(user.id),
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
            workoutSession: {
              select: {
                id: true,
                date: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 120,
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
            workoutSession: {
              select: {
                id: true,
                date: true,
              },
            },
          },
        },
      },
      orderBy: {
        sessionExercise: {
          workoutSession: {
            date: "asc",
          },
        },
      },
    }),
  ]);

  const weeklyVolumeByMuscle = computeWeeklyVolume(
    recentSetLogs.map((setLog) => ({
      muscleGroup: setLog.sessionExercise.exercise.muscleGroup,
      weightKg: setLog.weightKg,
      reps: setLog.reps,
    })),
  );

  const adherencePercent = Math.round(analytics.adherenceTrend * 100);
  const volumeEntries = Object.entries(weeklyVolumeByMuscle).sort((a, b) => b[1] - a[1]);
  const maxVolume = volumeEntries[0]?.[1] ?? 1;

  const exerciseProgressMap = new Map<
    string,
    {
      exerciseName: string;
      bodyPart: NonNullable<ReturnType<typeof mapMuscleGroupToBodyPart>>;
      sessions: Map<string, { date: Date; weightKg: number }>;
    }
  >();

  for (const setLog of progressSetLogs) {
    const exercise = setLog.sessionExercise.exercise;
    const bodyPart = mapMuscleGroupToBodyPart(exercise.muscleGroup);
    if (!bodyPart) {
      continue;
    }

    const session = setLog.sessionExercise.workoutSession;
    const entry =
      exerciseProgressMap.get(exercise.name) ??
      {
        exerciseName: exercise.name,
        bodyPart,
        sessions: new Map<string, { date: Date; weightKg: number }>(),
      };

    const current = entry.sessions.get(session.id);
    if (!current || setLog.weightKg > current.weightKg) {
      entry.sessions.set(session.id, {
        date: session.date,
        weightKg: setLog.weightKg,
      });
    }

    exerciseProgressMap.set(exercise.name, entry);
  }

  const exerciseProgressEntries: ExerciseProgressEntry[] = Array.from(exerciseProgressMap.values())
    .map((entry) => {
      const points = Array.from(entry.sessions.values())
        .sort((a, b) => a.date.getTime() - b.date.getTime())
        .map((point) => ({
          dateIso: point.date.toISOString(),
          dateLabel: formatDate(point.date),
          weightKg: point.weightKg,
        }));

      const latestPoint = points[points.length - 1];

      return {
        exerciseName: entry.exerciseName,
        bodyPart: entry.bodyPart,
        sessionCount: points.length,
        latestDateIso: latestPoint.dateIso,
        latestDateLabel: latestPoint.dateLabel,
        latestWeightKg: latestPoint.weightKg,
        bestWeightKg: Math.max(...points.map((point) => point.weightKg)),
        points,
      };
    })
    .sort((a, b) => {
      if (b.sessionCount !== a.sessionCount) {
        return b.sessionCount - a.sessionCount;
      }
      return new Date(b.latestDateIso).getTime() - new Date(a.latestDateIso).getTime();
    });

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
      <Card title="Progress" subtitle="Use this page to see whether training is working and what next week should look like.">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.45fr)_300px]">
          <div className="panel-soft p-4">
            <p className="section-kicker">Current focus</p>
            <ul className="mt-2 space-y-2 text-sm leading-6 text-soft">
              {priorities.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
          <div className="panel-soft p-4">
            <p className="section-kicker">How to read this page</p>
            <p className="mt-2 text-sm leading-6 text-soft">
              Start with the four headline signals. Then check next-week targets. Use the glossary button if any term is unfamiliar.
            </p>
          </div>
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card title="Adherence">
          <p className="text-3xl font-semibold text-main">{adherencePercent}%</p>
          <p className="mt-2 text-sm font-medium text-soft">{getAdherenceStatus(adherencePercent)}</p>
          <p className="mt-1 text-sm leading-6 text-muted">Higher adherence makes progress much easier to predict.</p>
        </Card>
        <Card title="Fatigue signal">
          <p className="text-3xl font-semibold text-main">{analytics.fatigueTrend.toFixed(1)}</p>
          <p className="mt-2 text-sm font-medium text-soft">{getFatigueStatus(analytics.fatigueTrend)}</p>
          <p className="mt-1 text-sm leading-6 text-muted">If this keeps rising, weekly load should become more conservative.</p>
        </Card>
        <Card title="Bodyweight delta">
          <p className="text-3xl font-semibold text-main">{analytics.bodyweightDelta.toFixed(1)} kg</p>
          <p className="mt-2 text-sm font-medium text-soft">{getBodyweightStatus(analytics.bodyweightDelta)}</p>
          <p className="mt-1 text-sm leading-6 text-muted">Use this to check whether nutrition is supporting your goal direction.</p>
        </Card>
        <Card title="Workout streak">
          <p className="text-3xl font-semibold text-main">{user.workoutStreakCount}</p>
          <p className="mt-2 text-sm font-medium text-soft">Best {user.workoutStreakBest}</p>
          <p className="mt-1 text-sm leading-6 text-muted">Increments when you finish a full workout session.</p>
        </Card>
      </div>

      <Card title="Next week targets" subtitle="These are the recommended changes for your next training week.">
        {overload.readinessMessage ? <div className="callout-warning mb-3 text-sm">{overload.readinessMessage}</div> : null}
        <div className="panel-soft mb-3 p-3 text-sm leading-6 text-soft">
          Add load = modest increase. Hold = repeat current loading. Reduce = small step back. Deload = planned easier week.
        </div>
        {lowConfidenceQuestions.length > 0 ? (
          <div className="callout-warning mb-3">
            <p className="text-xs font-semibold uppercase tracking-wide">More context needed</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6">
              {lowConfidenceQuestions.map((question) => (
                <li key={question}>{question}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="table-shell">
          <table className="text-sm">
            <thead className="text-left">
              <tr>
                <th className="px-3 py-2">Exercise</th>
                <th className="px-3 py-2">Current</th>
                <th className="px-3 py-2">Next week</th>
                <th className="px-3 py-2">Decision</th>
                <th className="px-3 py-2">Confidence</th>
                <th className="px-3 py-2">Reason</th>
              </tr>
            </thead>
            <tbody>
              {overload.recommendations.length > 0 ? (
                overload.recommendations.map((rec) => (
                  <tr key={rec.exerciseName}>
                    <td className="px-3 py-3 font-medium text-main">{rec.exerciseName}</td>
                    <td className="px-3 py-3 text-soft">{rec.currentLoadKg.toFixed(1)} kg</td>
                    <td className="px-3 py-3 text-soft">
                      {rec.nextLoadKg.toFixed(1)} kg | {rec.nextSets} sets
                    </td>
                    <td className="px-3 py-3">
                      <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", getActionClass(rec.action))}>
                        {getActionLabel(rec.action)}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      <div className="space-y-2">
                        <span
                          className={cn(
                            "inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize",
                            getConfidenceClass(rec.confidenceBand),
                          )}
                        >
                          {rec.confidenceBand} {Math.round(rec.confidenceScore * 100)}%
                        </span>
                        <div className="h-2 w-24 rounded-full bg-white/10">
                          <div
                            className={cn(
                              "h-2 rounded-full",
                              rec.confidenceBand === "high"
                                ? "bg-emerald-400"
                                : rec.confidenceBand === "medium"
                                  ? "bg-amber-400"
                                  : "bg-rose-400",
                            )}
                            style={{ width: `${Math.min(100, Math.max(6, Math.round(rec.confidenceScore * 100)))}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs leading-6 text-muted">
                      <p>{rec.reason}</p>
                      {rec.confidenceBand === "low" && rec.clarifyingQuestions && rec.clarifyingQuestions.length > 0 ? (
                        <ul className="mt-1 list-disc space-y-1 pl-4 text-[11px] text-amber-100">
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
                  <td className="px-3 py-3 text-muted" colSpan={6}>
                    {overload.readinessMessage ?? "No recommendation data yet. Log a few sessions with sets and RPE first."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card
        title="Exercise progress"
        subtitle="Pick a body part, then pick an exercise. The chart shows the heaviest set you logged in each session."
        titleClassName="text-xl md:text-2xl"
        subtitleClassName="text-base"
      >
        <ExerciseProgressExplorer entries={exerciseProgressEntries} />
      </Card>

      <Card title="Bodyweight and volume" subtitle="Track bodyweight regularly and monitor where your weekly work is going.">
        <div className="grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
          <div>
            <form action={logBodyweightAction} className="mb-4 flex flex-col gap-2">
              <input
                type="number"
                step="0.1"
                min={1}
                name="weightKg"
                placeholder="Log bodyweight (kg)"
                className="w-full px-3 py-3 text-sm"
                required
              />
              <button type="submit" className="btn-primary whitespace-nowrap">
                Save
              </button>
            </form>

            <div>
              <p className="section-kicker">Recent bodyweight</p>
              <ul className="mt-3 space-y-2 text-sm">
                {bodyweightLogs.slice(0, 8).map((log) => (
                  <li key={log.id} className="surface-row flex items-center justify-between px-3 py-2">
                    <span className="text-soft">{formatDate(log.date)}</span>
                    <span className="text-main">{log.weightKg.toFixed(1)} kg</span>
                  </li>
                ))}
                {bodyweightLogs.length === 0 ? <li className="text-sm text-muted">No bodyweight logs yet.</li> : null}
              </ul>
            </div>
          </div>

          <div>
            <p className="section-kicker">Weekly volume by muscle</p>
            <div className="mt-3 space-y-3">
              {volumeEntries.length > 0 ? (
                volumeEntries.map(([muscle, volume]) => (
                  <div key={muscle}>
                    <div className="mb-1 flex items-center justify-between text-xs text-soft">
                      <span className="capitalize">{muscle.replaceAll("_", " ")}</span>
                      <span>{volume.toFixed(0)}</span>
                    </div>
                    <div className="h-2 rounded-full bg-white/10">
                      <div
                        className="h-2 rounded-full bg-teal-400"
                        style={{
                          width: `${Math.min(100, (volume / maxVolume) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted">No volume data yet.</p>
              )}
            </div>
          </div>
        </div>
      </Card>

      <GlossaryFab entries={glossaryEntries} />
    </main>
  );
}
