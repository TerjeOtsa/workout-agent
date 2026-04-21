import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient, SessionStatus } from "@prisma/client";
import { addDays, startOfDay, startOfWeek, subDays } from "date-fns";
import { COMMON_EXERCISES } from "../lib/data/exercises";

function loadEnvFile(filePath: string) {
  if (!existsSync(filePath)) {
    return;
  }

  const content = readFileSync(filePath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separatorIndex = trimmed.indexOf("=");
    if (separatorIndex < 0) {
      continue;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    let value = trimmed.slice(separatorIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    process.env[key] = value;
  }
}

loadEnvFile(path.join(process.cwd(), ".env"));
loadEnvFile(path.join(process.cwd(), ".env.local"));

const prisma = new PrismaClient();

const SOURCE_TAG = "[synthetic-progress-seed]";
const DEMO_EMAIL = (process.env.DEMO_PROGRESS_EMAIL ?? "demo@overload.test").trim().toLowerCase();

type LoggedSet = {
  weightKg: number;
  reps: number;
  rpe: number;
  restSeconds?: number;
};

type LoggedExercise = {
  name: string;
  prescribedSets: number;
  repRange: string;
  prescribedRpe: number;
  sets: LoggedSet[];
  notes?: string;
  pain?: {
    location: string;
    painType: string;
    severity: number;
    whenOccurred: string;
    notes: string;
  };
};

type SessionBlueprint = {
  title: string;
  date: Date;
  durationMinutes: number;
  adherenceScore: number;
  fatigueScore: number;
  exercises: LoggedExercise[];
};

function daysAgo(days: number, hour = 18) {
  const date = subDays(startOfDay(new Date()), days);
  date.setHours(hour, 0, 0, 0);
  return date;
}

function bodyweightDate(days: number) {
  const date = subDays(startOfDay(new Date()), days);
  date.setHours(7, 30, 0, 0);
  return date;
}

function set(weightKg: number, reps: number, rpe: number, restSeconds = 90): LoggedSet {
  return { weightKg, reps, rpe, restSeconds };
}

function exercise(
  name: string,
  prescribedSets: number,
  repRange: string,
  prescribedRpe: number,
  sets: LoggedSet[],
  pain?: LoggedExercise["pain"],
): LoggedExercise {
  return {
    name,
    prescribedSets,
    repRange,
    prescribedRpe,
    sets,
    ...(pain ? { pain } : {}),
  };
}

function buildSessionBlueprints(): SessionBlueprint[] {
  return [
    {
      title: "Push strength base",
      date: daysAgo(38),
      durationMinutes: 62,
      adherenceScore: 0.94,
      fatigueScore: 5,
      exercises: [
        exercise("Bench Press", 3, "6-8", 7.5, [set(67.5, 8, 7.5, 150), set(67.5, 8, 7.5, 150), set(65, 9, 7, 120)]),
        exercise("Overhead Press", 3, "6-8", 7.5, [set(42.5, 8, 7.5, 120), set(42.5, 7, 8, 120), set(40, 8, 7.5, 105)]),
        exercise("Incline Dumbbell Press", 3, "8-12", 8, [set(24, 10, 8, 90), set(24, 10, 8, 90), set(22, 12, 8, 75)]),
      ],
    },
    {
      title: "Pull strength base",
      date: daysAgo(36),
      durationMinutes: 58,
      adherenceScore: 0.9,
      fatigueScore: 4,
      exercises: [
        exercise("Barbell Row", 3, "8-10", 7.5, [set(70, 8, 7.5, 120), set(70, 8, 7.5, 120), set(67.5, 9, 7.5, 105)]),
        exercise("Lat Pulldown", 3, "8-10", 8, [set(65, 10, 8, 90), set(62.5, 10, 8, 90), set(60, 11, 8, 75)]),
        exercise("Barbell Curl", 3, "10-12", 8, [set(27.5, 12, 8, 75), set(27.5, 11, 8.5, 75), set(25, 12, 8, 60)]),
      ],
    },
    {
      title: "Leg strength base",
      date: daysAgo(34),
      durationMinutes: 68,
      adherenceScore: 0.96,
      fatigueScore: 6,
      exercises: [
        exercise("Back Squat", 4, "5-6", 7.5, [set(100, 5, 7.5, 180), set(100, 5, 7.5, 180), set(97.5, 6, 7.5, 165), set(97.5, 6, 7.5, 165)]),
        exercise("Romanian Deadlift", 3, "6-8", 8, [set(110, 8, 8, 150), set(110, 8, 8, 150), set(105, 9, 8, 135)]),
        exercise("Leg Press", 3, "10-12", 8, [set(180, 10, 8, 120), set(180, 10, 8.5, 120), set(170, 12, 8, 105)]),
      ],
    },
    {
      title: "Push volume",
      date: daysAgo(28),
      durationMinutes: 60,
      adherenceScore: 0.88,
      fatigueScore: 6,
      exercises: [
        exercise("Bench Press", 3, "6-8", 7.5, [set(70, 8, 7.5, 150), set(70, 7, 8, 150), set(67.5, 8, 7.5, 120)]),
        exercise("Overhead Press", 3, "6-8", 7.5, [set(45, 7, 8, 120), set(45, 6, 8, 120), set(42.5, 7, 8, 105)]),
        exercise("Incline Dumbbell Press", 3, "8-12", 8, [set(26, 10, 8, 90), set(26, 9, 8.5, 90), set(24, 11, 8, 75)]),
      ],
    },
    {
      title: "Pull strength build",
      date: daysAgo(25),
      durationMinutes: 59,
      adherenceScore: 0.86,
      fatigueScore: 5,
      exercises: [
        exercise("Barbell Row", 3, "8-10", 7.5, [set(72.5, 8, 7.5, 120), set(72.5, 8, 8, 120), set(70, 9, 8, 105)]),
        exercise("Lat Pulldown", 3, "8-10", 8, [set(70, 10, 8, 90), set(67.5, 10, 8.5, 90), set(65, 10, 8.5, 75)]),
        exercise("Barbell Curl", 3, "10-12", 8, [set(30, 10, 8, 75), set(30, 10, 8.5, 75), set(27.5, 12, 8, 60)]),
      ],
    },
    {
      title: "Leg strength build",
      date: daysAgo(23),
      durationMinutes: 71,
      adherenceScore: 0.91,
      fatigueScore: 7,
      exercises: [
        exercise("Back Squat", 4, "5-6", 7.5, [set(105, 5, 7.5, 180), set(105, 5, 8, 180), set(102.5, 6, 8, 165), set(102.5, 6, 8, 165)]),
        exercise("Romanian Deadlift", 3, "6-8", 8, [set(115, 8, 8, 150), set(115, 8, 8.5, 150), set(110, 9, 8, 135)]),
        exercise("Leg Press", 3, "10-12", 8, [set(190, 10, 8, 120), set(190, 10, 8.5, 120), set(180, 12, 8, 105)]),
      ],
    },
    {
      title: "Push strength build",
      date: daysAgo(14),
      durationMinutes: 61,
      adherenceScore: 0.84,
      fatigueScore: 7,
      exercises: [
        exercise("Bench Press", 3, "6-8", 7.5, [set(72.5, 7, 8, 150), set(72.5, 7, 8, 150), set(70, 8, 8, 120)]),
        exercise("Overhead Press", 3, "6-8", 7.5, [set(47.5, 5, 8.5, 120), set(45, 6, 8.5, 120), set(42.5, 7, 8, 105)]),
        exercise("Incline Dumbbell Press", 3, "8-12", 8, [set(28, 8, 8.5, 90), set(26, 9, 8, 90), set(24, 11, 8, 75)]),
      ],
    },
    {
      title: "Upper accessory",
      date: daysAgo(10),
      durationMinutes: 42,
      adherenceScore: 0.82,
      fatigueScore: 5,
      exercises: [
        exercise("Dumbbell Lateral Raise", 3, "12-15", 8, [set(10, 15, 8, 60), set(10, 14, 8.5, 60), set(8, 16, 8, 45)]),
        exercise("Barbell Curl", 3, "10-12", 8, [set(30, 11, 8, 75), set(30, 10, 8.5, 75), set(27.5, 12, 8, 60)]),
        exercise("Triceps Pushdown", 3, "10-12", 8, [set(35, 12, 8, 60), set(35, 11, 8.5, 60), set(32.5, 12, 8, 45)]),
        exercise("Face Pull", 3, "12-15", 8, [set(25, 15, 8, 60), set(25, 14, 8.5, 60), set(22.5, 15, 8, 45)]),
      ],
    },
    {
      title: "Leg strength progression",
      date: daysAgo(9),
      durationMinutes: 70,
      adherenceScore: 0.86,
      fatigueScore: 7,
      exercises: [
        exercise("Back Squat", 4, "5-6", 7.5, [set(107.5, 5, 7.5, 180), set(107.5, 5, 8, 180), set(105, 6, 8, 165), set(105, 6, 8, 165)]),
        exercise("Romanian Deadlift", 3, "6-8", 8, [set(120, 8, 8, 150), set(120, 8, 8.5, 150), set(115, 9, 8, 135)]),
        exercise("Leg Press", 3, "10-12", 8, [set(200, 10, 8, 120), set(200, 10, 8.5, 120), set(190, 12, 8, 105)]),
      ],
    },
    {
      title: "Push fatigue week",
      date: daysAgo(7),
      durationMinutes: 58,
      adherenceScore: 0.8,
      fatigueScore: 8,
      exercises: [
        exercise("Bench Press", 3, "6-8", 7.5, [set(75, 6, 8, 150), set(75, 6, 8, 150), set(72.5, 7, 8, 120)]),
        exercise(
          "Overhead Press",
          3,
          "6-8",
          7.5,
          [set(45, 5, 9.5, 120), set(45, 5, 9.5, 120), set(42.5, 6, 9, 105)],
          {
            location: "left shoulder",
            painType: "pinching",
            severity: 5,
            whenOccurred: "near the top of the press",
            notes: "Shoulder felt cranky after the second working set.",
          },
        ),
        exercise("Incline Dumbbell Press", 3, "8-12", 8, [set(26, 8, 8.5, 90), set(24, 10, 8, 90), set(22, 11, 8, 75)]),
      ],
    },
    {
      title: "Pull fatigue week",
      date: daysAgo(5),
      durationMinutes: 55,
      adherenceScore: 0.78,
      fatigueScore: 7,
      exercises: [
        exercise("Barbell Row", 3, "8-10", 7.5, [set(80, 8, 7.5, 120), set(80, 8, 8, 120), set(77.5, 9, 8, 105)]),
        exercise(
          "Lat Pulldown",
          3,
          "8-10",
          8,
          [set(60, 8, 9.5, 90), set(57.5, 8, 9.5, 90), set(55, 7, 9.2, 75)],
          {
            location: "right elbow",
            painType: "tendon irritation",
            severity: 6,
            whenOccurred: "late in the set",
            notes: "Elbow started barking during the last two pulldown sets.",
          },
        ),
        exercise("Barbell Curl", 3, "10-12", 8, [set(32.5, 10, 8, 75), set(30, 11, 8.5, 75), set(27.5, 12, 8, 60)]),
      ],
    },
    {
      title: "Leg strength progression",
      date: daysAgo(3),
      durationMinutes: 73,
      adherenceScore: 0.82,
      fatigueScore: 8,
      exercises: [
        exercise("Back Squat", 4, "5-6", 7.5, [set(110, 5, 7.5, 180), set(110, 5, 8, 180), set(107.5, 6, 8, 165), set(107.5, 6, 8, 165)]),
        exercise("Romanian Deadlift", 3, "6-8", 8, [set(122.5, 7, 8.5, 150), set(120, 8, 8.5, 150), set(120, 8, 8, 135)]),
        exercise("Leg Press", 3, "10-12", 8, [set(195, 10, 8.5, 120), set(195, 10, 8.5, 120), set(185, 12, 8, 105)]),
      ],
    },
    {
      title: "Accessory pump",
      date: daysAgo(2),
      durationMinutes: 41,
      adherenceScore: 0.9,
      fatigueScore: 5,
      exercises: [
        exercise("Dumbbell Lateral Raise", 3, "12-15", 8, [set(12, 13, 8, 60), set(12, 12, 8.5, 60), set(10, 15, 8, 45)]),
        exercise("Barbell Curl", 3, "10-12", 8, [set(32.5, 11, 8, 75), set(30, 12, 8, 75), set(27.5, 13, 8, 60)]),
        exercise("Triceps Pushdown", 3, "10-12", 8, [set(37.5, 11, 8, 60), set(35, 12, 8, 60), set(32.5, 13, 8, 45)]),
        exercise("Face Pull", 3, "12-15", 8, [set(27.5, 14, 8, 60), set(27.5, 13, 8, 60), set(25, 15, 8, 45)]),
      ],
    },
    {
      title: "Push rebound with shoulder caution",
      date: daysAgo(1),
      durationMinutes: 57,
      adherenceScore: 0.83,
      fatigueScore: 7,
      exercises: [
        exercise("Bench Press", 3, "6-8", 7.5, [set(77.5, 6, 7.5, 150), set(77.5, 6, 8, 150), set(75, 7, 8, 120)]),
        exercise(
          "Overhead Press",
          3,
          "6-8",
          7.5,
          [set(40, 5, 9.5, 120), set(40, 4, 9.7, 120), set(37.5, 5, 9.3, 105)],
          {
            location: "left shoulder",
            painType: "pinching",
            severity: 6,
            whenOccurred: "mid-rep",
            notes: "Shoulder stayed irritated, so pressing strength backed off.",
          },
        ),
        exercise("Incline Dumbbell Press", 3, "8-12", 8, [set(24, 10, 8, 90), set(24, 10, 8, 90), set(22, 12, 8, 75)]),
      ],
    },
  ];
}

async function ensureExercises(exerciseNames: string[]) {
  const library = new Map(COMMON_EXERCISES.map((entry) => [entry.name, entry]));
  for (const name of exerciseNames) {
    const seed = library.get(name);
    if (!seed) {
      throw new Error(`Exercise "${name}" is not available in COMMON_EXERCISES.`);
    }

    await prisma.exercise.upsert({
      where: { name },
      update: {
        muscleGroup: seed.muscleGroup,
        movementPattern: seed.movementPattern,
        equipment: seed.equipment,
        isCompound: seed.isCompound,
      },
      create: seed,
    });
  }
}

async function ensurePreviousWeekPlans(userId: string) {
  const previousWeekStart = startOfWeek(subDays(new Date(), 7), { weekStartsOn: 1 });
  const existingWeek = await prisma.calendarWeek.findUnique({
    where: {
      userId_startDate: {
        userId,
        startDate: previousWeekStart,
      },
    },
    select: { id: true },
  });

  const week =
    existingWeek ??
    (await prisma.calendarWeek.create({
      data: {
        userId,
        startDate: previousWeekStart,
        notes: `${SOURCE_TAG} Previous week history`,
      },
      select: { id: true },
    }));

  const plans = [
    {
      dayOfWeek: 0,
      splitLabel: "Legs",
      focus: "Lower strength",
      durationMinutes: 65,
      sessionPlan: {
        exercises: [
          { exerciseName: "Back Squat", prescribedSets: 4, prescribedRepRange: "5-6", prescribedRpe: 7.5 },
          { exerciseName: "Romanian Deadlift", prescribedSets: 3, prescribedRepRange: "6-8", prescribedRpe: 8 },
          { exerciseName: "Leg Press", prescribedSets: 3, prescribedRepRange: "10-12", prescribedRpe: 8 },
        ],
      },
    },
    {
      dayOfWeek: 2,
      splitLabel: "Push",
      focus: "Upper push strength",
      durationMinutes: 60,
      sessionPlan: {
        exercises: [
          { exerciseName: "Bench Press", prescribedSets: 3, prescribedRepRange: "6-8", prescribedRpe: 7.5 },
          { exerciseName: "Overhead Press", prescribedSets: 3, prescribedRepRange: "6-8", prescribedRpe: 7.5 },
          { exerciseName: "Incline Dumbbell Press", prescribedSets: 3, prescribedRepRange: "8-12", prescribedRpe: 8 },
        ],
      },
    },
    {
      dayOfWeek: 4,
      splitLabel: "Pull",
      focus: "Upper pull strength",
      durationMinutes: 58,
      sessionPlan: {
        exercises: [
          { exerciseName: "Barbell Row", prescribedSets: 3, prescribedRepRange: "8-10", prescribedRpe: 7.5 },
          { exerciseName: "Lat Pulldown", prescribedSets: 3, prescribedRepRange: "8-10", prescribedRpe: 8 },
          { exerciseName: "Barbell Curl", prescribedSets: 3, prescribedRepRange: "10-12", prescribedRpe: 8 },
        ],
      },
    },
    {
      dayOfWeek: 6,
      splitLabel: "Upper accessory",
      focus: "Shoulders and arms pump",
      durationMinutes: 42,
      sessionPlan: {
        exercises: [
          { exerciseName: "Dumbbell Lateral Raise", prescribedSets: 3, prescribedRepRange: "12-15", prescribedRpe: 8 },
          { exerciseName: "Barbell Curl", prescribedSets: 3, prescribedRepRange: "10-12", prescribedRpe: 8 },
          { exerciseName: "Triceps Pushdown", prescribedSets: 3, prescribedRepRange: "10-12", prescribedRpe: 8 },
          { exerciseName: "Face Pull", prescribedSets: 3, prescribedRepRange: "12-15", prescribedRpe: 8 },
        ],
      },
    },
  ];

  const dayPlanIds = new Map<string, string>();
  for (const plan of plans) {
    const date = addDays(previousWeekStart, plan.dayOfWeek);
    const existingDayPlan = await prisma.calendarDayPlan.findUnique({
      where: {
        calendarWeekId_dayOfWeek: {
          calendarWeekId: week.id,
          dayOfWeek: plan.dayOfWeek,
        },
      },
      select: { id: true },
    });

    const dayPlan =
      existingDayPlan ??
      (await prisma.calendarDayPlan.create({
        data: {
          userId,
          calendarWeekId: week.id,
          date,
          dayOfWeek: plan.dayOfWeek,
          splitLabel: plan.splitLabel,
          focus: plan.focus,
          durationMinutes: plan.durationMinutes,
          isRestDay: false,
          sessionStatus: SessionStatus.COMPLETED,
          sessionPlan: plan.sessionPlan,
        },
        select: { id: true },
      }));

    dayPlanIds.set(startOfDay(date).toDateString(), dayPlan.id);
  }

  return dayPlanIds;
}

async function seedBodyweightLogs(userId: string) {
  const entries = [
    { days: 42, weightKg: 83.7 },
    { days: 35, weightKg: 83.4 },
    { days: 28, weightKg: 83.2 },
    { days: 21, weightKg: 83.0 },
    { days: 14, weightKg: 82.9 },
    { days: 10, weightKg: 82.8 },
    { days: 7, weightKg: 82.7 },
    { days: 3, weightKg: 82.6 },
  ];

  let created = 0;
  for (const entry of entries) {
    const date = bodyweightDate(entry.days);
    const exists = await prisma.bodyweightLog.findFirst({
      where: {
        userId,
        date: {
          gte: startOfDay(date),
          lt: addDays(startOfDay(date), 1),
        },
      },
      select: { id: true },
    });

    if (exists) {
      continue;
    }

    await prisma.bodyweightLog.create({
      data: {
        userId,
        date,
        weightKg: entry.weightKg,
      },
    });
    created += 1;
  }

  return created;
}

async function clearSyntheticHistory(userId: string) {
  const syntheticSessions = await prisma.workoutSession.findMany({
    where: {
      userId,
      notes: {
        contains: SOURCE_TAG,
      },
    },
    select: { id: true },
  });

  await prisma.painLog.deleteMany({
    where: {
      userId,
      OR: [
        {
          notes: {
            contains: SOURCE_TAG,
          },
        },
        {
          workoutSessionId: {
            in: syntheticSessions.map((session) => session.id),
          },
        },
      ],
    },
  });

  await prisma.workoutSession.deleteMany({
    where: {
      id: {
        in: syntheticSessions.map((session) => session.id),
      },
    },
  });
}

async function seedSessions(userId: string, dayPlanIds: Map<string, string>) {
  const sessions = buildSessionBlueprints();
  const exerciseNames = Array.from(new Set(sessions.flatMap((session) => session.exercises.map((entry) => entry.name))));
  await ensureExercises(exerciseNames);

  const exerciseMap = new Map(
    (
      await prisma.exercise.findMany({
        where: { name: { in: exerciseNames } },
        select: { id: true, name: true },
      })
    ).map((entry) => [entry.name, entry.id]),
  );

  let createdSessions = 0;
  let createdExercises = 0;
  let createdSets = 0;
  let createdPainLogs = 0;

  for (const session of sessions) {
    const workoutSession = await prisma.workoutSession.create({
      data: {
        userId,
        calendarDayPlanId: dayPlanIds.get(startOfDay(session.date).toDateString()) ?? null,
        date: session.date,
        durationMinutes: session.durationMinutes,
        notes: `${SOURCE_TAG} ${session.title}`,
        adherenceScore: session.adherenceScore,
        fatigueScore: session.fatigueScore,
        createdAt: session.date,
        updatedAt: session.date,
      },
      select: { id: true },
    });
    createdSessions += 1;

    for (let exerciseIndex = 0; exerciseIndex < session.exercises.length; exerciseIndex += 1) {
      const entry = session.exercises[exerciseIndex];
      const exerciseId = exerciseMap.get(entry.name);
      if (!exerciseId) {
        throw new Error(`Missing exercise ID for ${entry.name}.`);
      }

      const sessionExercise = await prisma.sessionExercise.create({
        data: {
          workoutSessionId: workoutSession.id,
          exerciseId,
          sequence: exerciseIndex + 1,
          prescribedSets: entry.prescribedSets,
          prescribedRepRange: entry.repRange,
          prescribedRpe: entry.prescribedRpe,
          notes: entry.notes ?? null,
          createdAt: session.date,
          updatedAt: session.date,
        },
        select: { id: true },
      });
      createdExercises += 1;

      for (let setIndex = 0; setIndex < entry.sets.length; setIndex += 1) {
        const loggedSet = entry.sets[setIndex];
        await prisma.setLog.create({
          data: {
            sessionExerciseId: sessionExercise.id,
            setNumber: setIndex + 1,
            weightKg: loggedSet.weightKg,
            reps: loggedSet.reps,
            rpe: loggedSet.rpe,
            restSeconds: loggedSet.restSeconds ?? 90,
            completed: true,
            createdAt: new Date(session.date.getTime() + (exerciseIndex * 12 + setIndex * 3) * 60 * 1000),
          },
        });
        createdSets += 1;
      }

      if (entry.pain) {
        await prisma.painLog.create({
          data: {
            userId,
            workoutSessionId: workoutSession.id,
            sessionExerciseId: sessionExercise.id,
            exerciseId,
            location: entry.pain.location,
            painType: entry.pain.painType,
            severity: entry.pain.severity,
            whenOccurred: entry.pain.whenOccurred,
            aggravatingMovement: entry.name,
            notes: `${SOURCE_TAG} ${entry.pain.notes}`,
            createdAt: new Date(session.date.getTime() + 100 * 60 * 1000),
          },
        });
        createdPainLogs += 1;
      }
    }
  }

  return {
    createdSessions,
    createdExercises,
    createdSets,
    createdPainLogs,
  };
}

async function updateUserSnapshot(userId: string) {
  await prisma.user.update({
    where: { id: userId },
    data: {
      workoutStreakCount: 2,
      workoutStreakBest: 5,
      workoutStreakLastDate: daysAgo(1),
    },
  });
}

async function summarizeExerciseTrends(userId: string) {
  const sessionExercises = await prisma.sessionExercise.findMany({
    where: {
      workoutSession: {
        userId,
        notes: {
          contains: SOURCE_TAG,
        },
      },
    },
    include: {
      exercise: true,
      setLogs: true,
      workoutSession: {
        select: { date: true },
      },
    },
    orderBy: {
      workoutSession: {
        date: "asc",
      },
    },
  });

  const tracked = new Map<string, { first: number; latest: number; sessions: number }>();
  for (const entry of sessionExercises) {
    const topWeight = Math.max(...entry.setLogs.map((setLog) => setLog.weightKg));
    const current = tracked.get(entry.exercise.name);
    if (!current) {
      tracked.set(entry.exercise.name, { first: topWeight, latest: topWeight, sessions: 1 });
      continue;
    }

    tracked.set(entry.exercise.name, {
      first: current.first,
      latest: topWeight,
      sessions: current.sessions + 1,
    });
  }

  return Array.from(tracked.entries())
    .map(([exerciseName, values]) => ({
      exerciseName,
      firstWeightKg: values.first,
      latestWeightKg: values.latest,
      deltaKg: Number((values.latest - values.first).toFixed(1)),
      sessions: values.sessions,
    }))
    .sort((left, right) => right.sessions - left.sessions || left.exerciseName.localeCompare(right.exerciseName));
}

async function main() {
  const user = await prisma.user.findUnique({
    where: { email: DEMO_EMAIL },
    select: { id: true, email: true },
  });

  if (!user) {
    throw new Error(`Could not find demo user ${DEMO_EMAIL}.`);
  }

  await clearSyntheticHistory(user.id);
  const dayPlanIds = await ensurePreviousWeekPlans(user.id);
  const bodyweightAdded = await seedBodyweightLogs(user.id);
  const sessionSummary = await seedSessions(user.id, dayPlanIds);
  await updateUserSnapshot(user.id);
  const trends = await summarizeExerciseTrends(user.id);

  console.log(
    JSON.stringify(
      {
        user: user.email,
        bodyweightAdded,
        ...sessionSummary,
        sampleTrends: trends.filter((entry) =>
          ["Back Squat", "Bench Press", "Barbell Row", "Romanian Deadlift", "Overhead Press", "Lat Pulldown"].includes(
            entry.exerciseName,
          ),
        ),
      },
      null,
      2,
    ),
  );
}

main()
  .catch(async (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
