import { subWeeks } from "date-fns";
import { BaseAgent } from "@/lib/agents/base";
import { prisma } from "@/lib/prisma";
import { decideProgression } from "@/lib/overload/progression";
import { buildConfidenceCoachResult } from "@/lib/overload/confidence";
import type { ProgressiveOverloadAgentInput, ProgressiveOverloadAgentOutput } from "@/lib/agents/contracts";
import type { SetPerformance } from "@/lib/overload/progression";

const MIN_READINESS_DAYS = 7;
const MIN_LOGGED_SESSIONS = 2;
const MIN_LOGGED_SETS = 6;

function readinessMessage(input: {
  hasData: boolean;
  daysSinceFirstLog: number;
  loggedSessions: number;
  loggedSets: number;
}) {
  if (!input.hasData) {
    return "Log your first week of training before progression recommendations are shown.";
  }
  if (input.daysSinceFirstLog < MIN_READINESS_DAYS) {
    const daysRemaining = MIN_READINESS_DAYS - input.daysSinceFirstLog;
    return `Progression recommendations unlock after week 1. Keep logging for ${daysRemaining} more day${daysRemaining === 1 ? "" : "s"}.`;
  }
  if (input.loggedSessions < MIN_LOGGED_SESSIONS || input.loggedSets < MIN_LOGGED_SETS) {
    return "Not enough logged training quality yet. Add at least a couple more full sessions with set data.";
  }
  return null;
}

export class ProgressiveOverloadAgent extends BaseAgent<
  ProgressiveOverloadAgentInput,
  ProgressiveOverloadAgentOutput
> {
  constructor() {
    super("ProgressiveOverloadAgent");
  }

  async execute(_userId: string, input: ProgressiveOverloadAgentInput): Promise<ProgressiveOverloadAgentOutput> {
    const now = new Date();
    const recentWindowStart = subWeeks(now, 2);
    const [recentSessionExercises, recentPainLogs, recentSessions, recentPlans, firstLoggedSession, loggedSessions, loggedSets] = await Promise.all([
      prisma.sessionExercise.findMany({
        where: {
          workoutSession: {
            userId: input.userId,
            date: { gte: recentWindowStart, lte: now },
          },
        },
        include: {
          exercise: true,
          setLogs: true,
          workoutSession: true,
        },
        orderBy: {
          createdAt: "desc",
        },
      }),
      prisma.painLog.findMany({
        where: {
          userId: input.userId,
          createdAt: { gte: recentWindowStart, lte: now },
        },
      }),
      prisma.workoutSession.count({
        where: {
          userId: input.userId,
          date: { gte: recentWindowStart, lte: now },
        },
      }),
      prisma.calendarDayPlan.count({
        where: {
          userId: input.userId,
          date: { gte: recentWindowStart, lte: now },
          isRestDay: false,
        },
      }),
      prisma.workoutSession.findFirst({
        where: {
          userId: input.userId,
          sessionExercises: {
            some: {
              setLogs: {
                some: {},
              },
            },
          },
        },
        select: { date: true },
        orderBy: { date: "asc" },
      }),
      prisma.workoutSession.count({
        where: {
          userId: input.userId,
          sessionExercises: {
            some: {
              setLogs: {
                some: {},
              },
            },
          },
        },
      }),
      prisma.setLog.count({
        where: {
          sessionExercise: {
            workoutSession: {
              userId: input.userId,
            },
          },
        },
      }),
    ]);

    const daysSinceFirstLog = firstLoggedSession
      ? Math.floor((Date.now() - firstLoggedSession.date.getTime()) / (1000 * 60 * 60 * 24))
      : 0;
    const gateMessage = readinessMessage({
      hasData: Boolean(firstLoggedSession),
      daysSinceFirstLog,
      loggedSessions,
      loggedSets,
    });
    if (gateMessage) {
      return {
        recommendations: [],
        readinessMessage: gateMessage,
      };
    }

    const adherenceRate = recentPlans === 0 ? 1 : recentSessions / recentPlans;
    const latestByExercise = new Map<string, (typeof recentSessionExercises)[number]>();

    for (const item of recentSessionExercises) {
      if (!latestByExercise.has(item.exercise.name)) {
        latestByExercise.set(item.exercise.name, item);
      }
    }

    const recommendations = Array.from(latestByExercise.values())
      .slice(0, 12)
      .map((sessionExercise) => {
        const daysOld = Math.floor(
          (Date.now() - sessionExercise.workoutSession.date.getTime()) / (1000 * 60 * 60 * 24),
        );
        const painForExercise = recentPainLogs
          .filter((pain) => pain.exerciseId === sessionExercise.exerciseId || pain.location.toLowerCase().includes(sessionExercise.exercise.muscleGroup))
          .map((pain) => pain.severity);

        const painSeverity =
          painForExercise.length === 0
            ? 0
            : painForExercise.reduce((sum, value) => sum + value, 0) / painForExercise.length;

        const loadValues = sessionExercise.setLogs.map((setLog) => setLog.weightKg);
        const currentLoadKg = loadValues.length > 0 ? Math.max(...loadValues) : 0;
        const setPerformances: SetPerformance[] = sessionExercise.setLogs.map((setLog) => ({
          targetReps: Number(sessionExercise.prescribedRepRange?.split("-")[0] ?? setLog.reps),
          actualReps: setLog.reps,
          rpe: setLog.rpe,
        }));
        const rpeLoggedCount = sessionExercise.setLogs.filter((setLog) => setLog.rpe !== null).length;
        const rpeCoverage =
          sessionExercise.setLogs.length === 0 ? 0 : rpeLoggedCount / sessionExercise.setLogs.length;
        const confidenceCoach = buildConfidenceCoachResult({
          exerciseName: sessionExercise.exercise.name,
          setLogsCount: sessionExercise.setLogs.length,
          prescribedSets: sessionExercise.prescribedSets,
          rpeCoverage,
          adherenceRate,
          painSeverity,
          daysOld,
          hasRepRange: Boolean(sessionExercise.prescribedRepRange && sessionExercise.prescribedRepRange.includes("-")),
        });

        const decision = decideProgression({
          exerciseName: sessionExercise.exercise.name,
          isCompound: sessionExercise.exercise.isCompound,
          currentLoadKg,
          currentSets: sessionExercise.prescribedSets ?? Math.max(1, sessionExercise.setLogs.length),
          painSeverity,
          weekNumber: 1,
          weeksSinceDeload: 5,
          adherenceRate,
          setPerformances,
        });

        return {
          exerciseName: sessionExercise.exercise.name,
          currentLoadKg,
          nextLoadKg: decision.nextLoadKg,
          nextSets: decision.nextSets,
          action: decision.action,
          reason: decision.reason,
          confidenceScore: confidenceCoach.confidenceScore,
          confidenceBand: confidenceCoach.confidenceBand,
          clarifyingQuestions:
            confidenceCoach.confidenceBand === "low" ? confidenceCoach.clarifyingQuestions : undefined,
        };
      });

    return { recommendations };
  }
}
