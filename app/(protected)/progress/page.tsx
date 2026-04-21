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

function getAdherenceColor(percent: number) {
  if (percent >= 85) return "text-emerald-600";
  if (percent >= 65) return "text-amber-600";
  return "text-rose-600";
}

function getFatigueStatus(value: number) {
  if (value <= 4) return "Low fatigue";
  if (value <= 7) return "Manageable fatigue";
  return "High fatigue";
}

function getFatigueColor(value: number) {
  if (value <= 4) return "text-emerald-600";
  if (value <= 7) return "text-amber-600";
  return "text-rose-600";
}

function getBodyweightStatus(delta: number) {
  if (delta > 0.3) return "Trending up";
  if (delta < -0.3) return "Trending down";
  return "Mostly stable";
}

function getBodyweightColor(delta: number) {
  if (Math.abs(delta) <= 0.3) return "text-emerald-600";
  return "text-amber-600";
}

function getStreakColor(streak: number) {
  if (streak >= 7) return "text-emerald-600";
  if (streak >= 3) return "text-amber-600";
  return "text-slate-500";
}

function getActionLabel(action: string) {
  if (action === "increase") return "Add load";
  if (action === "hold") return "Hold";
  if (action === "decrease") return "Reduce";
  if (action === "deload") return "Deload";
  return action;
}

function getActionClass(action: string) {
  if (action === "increase") return "bg-emerald-100 text-emerald-700";
  if (action === "hold") return "bg-slate-100 text-slate-600";
  if (action === "decrease") return "bg-amber-100 text-amber-700";
  if (action === "deload") return "bg-rose-100 text-rose-700";
  return "bg-slate-100 text-slate-600";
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
      {priorities.length > 0 ? (
        <div className="panel-soft p-4">
          <p className="section-kicker mb-2">Focus this week</p>
          <ul className="space-y-1 text-sm text-soft">
            {priorities.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card
          title="Adherence"
          className={cn(
            "border-l-[3px]",
            adherencePercent >= 85 ? "border-l-emerald-400" : adherencePercent >= 65 ? "border-l-amber-400" : "border-l-rose-400",
          )}
        >
          <p className={cn("text-3xl font-semibold", getAdherenceColor(adherencePercent))}>{adherencePercent}%</p>
          <p className={cn("mt-2 text-sm font-semibold", getAdherenceColor(adherencePercent))}>{getAdherenceStatus(adherencePercent)}</p>
        </Card>
        <Card
          title="Fatigue"
          className={cn(
            "border-l-[3px]",
            analytics.fatigueTrend <= 4 ? "border-l-emerald-400" : analytics.fatigueTrend <= 7 ? "border-l-amber-400" : "border-l-rose-400",
          )}
        >
          <p className={cn("text-3xl font-semibold", getFatigueColor(analytics.fatigueTrend))}>{analytics.fatigueTrend.toFixed(1)}</p>
          <p className={cn("mt-2 text-sm font-semibold", getFatigueColor(analytics.fatigueTrend))}>{getFatigueStatus(analytics.fatigueTrend)}</p>
        </Card>
        <Card
          title="Bodyweight"
          className={cn("border-l-[3px]", Math.abs(analytics.bodyweightDelta) <= 0.3 ? "border-l-emerald-400" : "border-l-amber-400")}
        >
          <p className={cn("text-3xl font-semibold", getBodyweightColor(analytics.bodyweightDelta))}>
            {analytics.bodyweightDelta > 0 ? "+" : ""}{analytics.bodyweightDelta.toFixed(1)} kg
          </p>
          <p className={cn("mt-2 text-sm font-semibold", getBodyweightColor(analytics.bodyweightDelta))}>{getBodyweightStatus(analytics.bodyweightDelta)}</p>
        </Card>
        <Card
          title="Streak"
          className={cn(
            "border-l-[3px]",
            user.workoutStreakCount >= 7 ? "border-l-emerald-400" : user.workoutStreakCount >= 3 ? "border-l-amber-400" : "border-l-slate-300",
          )}
        >
          <div className="flex items-baseline gap-2">
            <p className={cn("text-3xl font-semibold", getStreakColor(user.workoutStreakCount))}>{user.workoutStreakCount}</p>
            <span className="text-sm font-medium text-muted">days</span>
          </div>
          <p className="mt-2 text-sm font-medium text-muted">Best: {user.workoutStreakBest} days</p>
        </Card>
      </div>

      <Card title="Next week targets">
        {overload.readinessMessage ? (
          <div className="callout-warning mb-3 text-sm">{overload.readinessMessage}</div>
        ) : null}
        {lowConfidenceQuestions.length > 0 ? (
          <div className="callout-warning mb-3">
            <p className="text-xs font-semibold uppercase tracking-wide">More context needed</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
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
                <th className="px-3 py-2.5">Exercise</th>
                <th className="px-3 py-2.5">Current</th>
                <th className="px-3 py-2.5">Next week</th>
                <th className="px-3 py-2.5">Action</th>
                <th className="px-3 py-2.5">Reason</th>
              </tr>
            </thead>
            <tbody>
              {overload.recommendations.length > 0 ? (
                overload.recommendations.map((rec) => (
                  <tr key={rec.exerciseName}>
                    <td className="px-3 py-3 font-medium text-main">{rec.exerciseName}</td>
                    <td className="px-3 py-3 text-soft">{rec.currentLoadKg.toFixed(1)} kg</td>
                    <td className="px-3 py-3 text-soft">
                      {rec.nextLoadKg.toFixed(1)} kg · {rec.nextSets} sets
                    </td>
                    <td className="px-3 py-3">
                      <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", getActionClass(rec.action))}>
                        {getActionLabel(rec.action)}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-xs leading-5 text-muted">{rec.reason}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td className="px-3 py-3 text-muted" colSpan={5}>
                    {overload.readinessMessage ?? "No data yet. Log a few sessions first."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Exercise progress">
        <ExerciseProgressExplorer entries={exerciseProgressEntries} />
      </Card>

      <Card title="Bodyweight &amp; volume">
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
                    <div className="h-2 rounded-full bg-slate-200">
                      <div
                        className="h-2 rounded-full bg-teal-600"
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
