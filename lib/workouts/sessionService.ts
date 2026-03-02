import { SessionStatus } from "@prisma/client";
import { differenceInCalendarDays, isSameDay, startOfDay } from "date-fns";
import type { AgentRequestExecution } from "@/lib/agents/contracts";
import { prisma } from "@/lib/prisma";
import { estimateE1RM, estimateTopSetE1RM } from "@/lib/overload/e1rm";

export type SessionPlanExercise = {
  exerciseName: string;
  prescribedSets: number;
  prescribedRepRange: string;
  prescribedRpe: number;
  notes?: string;
};

export type SessionPlanMetadata = {
  requestExecution?: AgentRequestExecution;
  tuningSummary?: string;
};

type WorkoutStreakState = {
  currentStreak: number;
  bestStreak: number;
  lastDate: Date | null;
};

export function parseSessionPlan(sessionPlan: unknown): SessionPlanExercise[] {
  if (!sessionPlan || typeof sessionPlan !== "object") return [];
  if (!("exercises" in sessionPlan)) return [];
  const exercises = (sessionPlan as { exercises?: unknown }).exercises;
  if (!Array.isArray(exercises)) return [];
  return exercises.filter((item): item is SessionPlanExercise => {
    if (!item || typeof item !== "object") return false;
    const candidate = item as Record<string, unknown>;
    return (
      typeof candidate.exerciseName === "string" &&
      typeof candidate.prescribedSets === "number" &&
      typeof candidate.prescribedRepRange === "string"
    );
  });
}

export function parseSessionPlanMetadata(sessionPlan: unknown): SessionPlanMetadata {
  if (!sessionPlan || typeof sessionPlan !== "object") {
    return {};
  }

  const candidate = sessionPlan as {
    requestExecution?: AgentRequestExecution;
    tuningSummary?: unknown;
  };

  return {
    requestExecution:
      candidate.requestExecution && typeof candidate.requestExecution === "object"
        ? candidate.requestExecution
        : undefined,
    tuningSummary: typeof candidate.tuningSummary === "string" ? candidate.tuningSummary : undefined,
  };
}

export function computeNextWorkoutStreak(state: WorkoutStreakState, completionDate: Date) {
  const completionDay = startOfDay(completionDate);
  const lastDate = state.lastDate ? startOfDay(state.lastDate) : null;

  let nextStreak = state.currentStreak;
  if (!lastDate) {
    nextStreak = 1;
  } else if (isSameDay(lastDate, completionDay)) {
    nextStreak = state.currentStreak;
  } else if (differenceInCalendarDays(completionDay, lastDate) === 1) {
    nextStreak = state.currentStreak + 1;
  } else {
    nextStreak = 1;
  }

  return {
    currentStreak: nextStreak,
    bestStreak: Math.max(state.bestStreak, nextStreak),
    lastDate: completionDay,
  };
}

export async function findWorkoutSessionForDayPlan(userId: string, dayPlanId: string) {
  return prisma.workoutSession.findFirst({
    where: {
      userId,
      calendarDayPlanId: dayPlanId,
    },
    include: {
      sessionExercises: {
        include: {
          exercise: true,
          setLogs: {
            orderBy: { setNumber: "asc" },
          },
        },
        orderBy: { sequence: "asc" },
      },
    },
  });
}

export async function startWorkoutSessionForDayPlan(userId: string, dayPlanId: string) {
  const existing = await findWorkoutSessionForDayPlan(userId, dayPlanId);

  if (existing) {
    return existing;
  }

  const dayPlan = await prisma.calendarDayPlan.findFirst({
    where: {
      id: dayPlanId,
      userId,
      isRestDay: false,
    },
  });

  if (!dayPlan) {
    return null;
  }

  const createdSession = await prisma.workoutSession.create({
    data: {
      userId,
      calendarDayPlanId: dayPlan.id,
      date: dayPlan.date,
      durationMinutes: dayPlan.durationMinutes,
      adherenceScore: 0,
      fatigueScore: 0,
    },
  });

  const planExercises = parseSessionPlan(dayPlan.sessionPlan);
  for (let i = 0; i < planExercises.length; i += 1) {
    const planExercise = planExercises[i];
    const exercise = await prisma.exercise.findFirst({
      where: {
        name: planExercise.exerciseName,
      },
    });
    if (!exercise) {
      continue;
    }

    await prisma.sessionExercise.create({
      data: {
        workoutSessionId: createdSession.id,
        exerciseId: exercise.id,
        sequence: i + 1,
        prescribedSets: planExercise.prescribedSets,
        prescribedRepRange: planExercise.prescribedRepRange,
        prescribedRpe: planExercise.prescribedRpe,
        notes: planExercise.notes,
      },
    });
  }

  return prisma.workoutSession.findUnique({
    where: { id: createdSession.id },
    include: {
      sessionExercises: {
        include: {
          exercise: true,
          setLogs: {
            orderBy: { setNumber: "asc" },
          },
        },
        orderBy: { sequence: "asc" },
      },
    },
  });
}

export async function updateDayPlanSessionPlan(
  userId: string,
  dayPlanId: string,
  exercises: SessionPlanExercise[],
  metadata?: SessionPlanMetadata,
) {
  return prisma.calendarDayPlan.updateMany({
    where: { id: dayPlanId, userId },
    data: {
      sessionPlan: {
        exercises,
        ...(metadata?.requestExecution ? { requestExecution: metadata.requestExecution } : {}),
        ...(metadata?.tuningSummary ? { tuningSummary: metadata.tuningSummary } : {}),
      },
    },
  });
}

export async function markDayPlanCompleted(userId: string, dayPlanId: string) {
  return prisma.$transaction(async (tx) => {
    const dayPlan = await tx.calendarDayPlan.findFirst({
      where: { id: dayPlanId, userId },
      select: {
        id: true,
        sessionStatus: true,
      },
    });

    if (!dayPlan) {
      return {
        updated: false,
        currentStreak: 0,
        bestStreak: 0,
      };
    }

    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        workoutStreakCount: true,
        workoutStreakBest: true,
        workoutStreakLastDate: true,
      },
    });

    if (dayPlan.sessionStatus === SessionStatus.COMPLETED) {
      return {
        updated: false,
        currentStreak: user.workoutStreakCount,
        bestStreak: user.workoutStreakBest,
      };
    }

    await tx.calendarDayPlan.update({
      where: { id: dayPlanId },
      data: { sessionStatus: SessionStatus.COMPLETED },
    });

    const next = computeNextWorkoutStreak(
      {
        currentStreak: user.workoutStreakCount,
        bestStreak: user.workoutStreakBest,
        lastDate: user.workoutStreakLastDate,
      },
      new Date(),
    );
    await tx.user.update({
      where: { id: userId },
      data: {
        workoutStreakCount: next.currentStreak,
        workoutStreakBest: next.bestStreak,
        workoutStreakLastDate: next.lastDate,
      },
    });

    return {
      updated: true,
      currentStreak: next.currentStreak,
      bestStreak: next.bestStreak,
    };
  });
}

export async function getExerciseWorkingRecord(userId: string, exerciseId: string) {
  const historicalSets = await prisma.setLog.findMany({
    where: {
      sessionExercise: {
        exerciseId,
        workoutSession: {
          userId,
        },
      },
    },
    select: {
      weightKg: true,
      reps: true,
      sessionExercise: {
        select: {
          workoutSession: {
            select: {
              date: true,
            },
          },
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
    take: 200,
  });

  if (historicalSets.length === 0) {
    return null;
  }

  const topByWeight = [...historicalSets].sort((a, b) => b.weightKg - a.weightKg || b.reps - a.reps)[0];
  const topByE1rm = [...historicalSets].sort(
    (a, b) => estimateE1RM(b.weightKg, b.reps) - estimateE1RM(a.weightKg, a.reps),
  )[0];

  return {
    heaviestSet: {
      weightKg: topByWeight.weightKg,
      reps: topByWeight.reps,
      date: topByWeight.sessionExercise.workoutSession.date,
    },
    bestE1rm: {
      value: estimateE1RM(topByE1rm.weightKg, topByE1rm.reps),
      date: topByE1rm.sessionExercise.workoutSession.date,
    },
  };
}

export async function getExerciseE1rmTrend(userId: string) {
  const sessionExercises = await prisma.sessionExercise.findMany({
    where: {
      workoutSession: {
        userId,
      },
    },
    include: {
      exercise: true,
      workoutSession: true,
      setLogs: true,
    },
    orderBy: {
      workoutSession: {
        date: "asc",
      },
    },
  });

  return sessionExercises
    .filter((item) => item.setLogs.length > 0)
    .map((item) => ({
      exerciseName: item.exercise.name,
      date: item.workoutSession.date,
      e1rm: estimateTopSetE1RM(item.setLogs.map((setLog) => ({ weightKg: setLog.weightKg, reps: setLog.reps }))),
      volume: item.setLogs.reduce((sum, setLog) => sum + setLog.weightKg * setLog.reps, 0),
    }));
}
