import bcrypt from "bcryptjs";
import { ActivityLevel, Prisma, SplitType, UserGoal, UserRole } from "@prisma/client";
import { PrismaClient } from "@prisma/client";
import { addDays, startOfWeek } from "date-fns";
import { COMMON_EXERCISES } from "../lib/data/exercises";

const prisma = new PrismaClient();

async function seedExercises() {
  for (const exercise of COMMON_EXERCISES) {
    await prisma.exercise.upsert({
      where: { name: exercise.name },
      update: {
        muscleGroup: exercise.muscleGroup,
        movementPattern: exercise.movementPattern,
        equipment: exercise.equipment,
        isCompound: exercise.isCompound,
      },
      create: exercise,
    });
  }
}

async function seedDemoUser() {
  const requestedEmail = (process.env.SEED_ADMIN_EMAIL ?? "").trim().toLowerCase();
  const legacyEmail = "demo@overload.local";
  const requestedPassword = (process.env.SEED_ADMIN_PASSWORD ?? "").trim();
  if (!requestedEmail || requestedEmail === "your-admin@email.com") {
    throw new Error("Set SEED_ADMIN_EMAIL in .env before seeding.");
  }
  if (!requestedPassword || requestedPassword === "replace-with-strong-password" || requestedPassword.length < 12) {
    throw new Error("Set SEED_ADMIN_PASSWORD in .env before seeding (minimum 12 characters).");
  }
  const email = requestedEmail;
  const plainPassword = requestedPassword;
  const passwordHash = await bcrypt.hash(plainPassword, 10);

  const currentAdmin = await prisma.user.findUnique({
    where: { email },
    select: { id: true },
  });
  if (!currentAdmin) {
    const legacyAdmin = await prisma.user.findUnique({
      where: { email: legacyEmail },
      select: { id: true },
    });
    if (legacyAdmin) {
      await prisma.user.update({
        where: { id: legacyAdmin.id },
        data: {
          email,
        },
      });
    }
  }

  const user = await prisma.user.upsert({
    where: { email },
    update: {
      passwordHash,
      role: UserRole.ADMIN,
      loginEnabled: true,
      canManageUsers: true,
      canViewAgentRunLogs: true,
      name: "Demo Athlete",
      sex: "male",
      age: 32,
      heightCm: 178,
      activityLevel: ActivityLevel.MODERATE,
      nutritionGoal: UserGoal.MAINTAIN,
    },
    create: {
      email,
      passwordHash,
      role: UserRole.ADMIN,
      loginEnabled: true,
      canManageUsers: true,
      canViewAgentRunLogs: true,
      name: "Demo Athlete",
      sex: "male",
      age: 32,
      heightCm: 178,
      activityLevel: ActivityLevel.MODERATE,
      nutritionGoal: UserGoal.MAINTAIN,
      targetRateKgPerWeek: 0.25,
    },
  });

  await prisma.user.updateMany({
    where: { email: legacyEmail },
    data: {
      role: UserRole.USER,
      loginEnabled: false,
      canManageUsers: false,
      canViewAgentRunLogs: false,
    },
  });

  await prisma.goalProfile.updateMany({
    where: { userId: user.id },
    data: { isActive: false },
  });

  const goalProfile = await prisma.goalProfile.create({
    data: {
      userId: user.id,
      rawText:
        "I wanna train 5-6 days a week, push pull legs, 45 minutes, home gym, focus on legs, avoid burpees.",
      frequencyMin: 5,
      frequencyMax: 6,
      preferredSplit: SplitType.PPL,
      equipment: ["home gym", "barbell", "dumbbells"],
      sessionMinutes: 45,
      primaryGoals: ["strength", "hypertrophy"],
      likedExercises: ["back squat", "bench press"],
      dislikedExercises: ["burpees"],
      injuries: ["right knee issue"],
      painMentions: ["knee pain"],
      structuredGoal: {
        frequencyMin: 5,
        frequencyMax: 6,
        preferredSplit: "PPL",
        equipment: ["home gym", "barbell", "dumbbells"],
      },
      isActive: true,
    },
  });

  const weekStart = startOfWeek(new Date(), { weekStartsOn: 1 });
  const week = await prisma.calendarWeek.upsert({
    where: {
      userId_startDate: {
        userId: user.id,
        startDate: weekStart,
      },
    },
    update: {},
    create: {
      userId: user.id,
      startDate: weekStart,
      notes: "Seeded week plan",
    },
  });

  const examplePlans = [
    { split: "Push", focus: "Upper push strength", rest: false },
    { split: "Pull", focus: "Upper pull + posterior chain", rest: false },
    { split: "Legs", focus: "Leg emphasis", rest: false },
    { split: "Rest", focus: "Recovery", rest: true },
    { split: "Push", focus: "Volume push", rest: false },
    { split: "Pull", focus: "Volume pull", rest: false },
    { split: "Legs", focus: "Leg hypertrophy", rest: false },
  ];

  for (let day = 0; day < 7; day += 1) {
    const dayTemplate = examplePlans[day];
    await prisma.calendarDayPlan.upsert({
      where: {
        calendarWeekId_dayOfWeek: {
          calendarWeekId: week.id,
          dayOfWeek: day,
        },
      },
      update: {
        date: addDays(weekStart, day),
        splitLabel: dayTemplate.split,
        focus: dayTemplate.focus,
        isRestDay: dayTemplate.rest,
        durationMinutes: dayTemplate.rest ? 20 : 45,
        sessionPlan: dayTemplate.rest
          ? Prisma.JsonNull
          : ({
              exercises: [
                {
                  exerciseName: "Back Squat",
                  prescribedSets: 4,
                  prescribedRepRange: "4-6",
                  prescribedRpe: 7.5,
                },
                {
                  exerciseName: "Bench Press",
                  prescribedSets: 4,
                  prescribedRepRange: "5-8",
                  prescribedRpe: 7.5,
                },
                {
                  exerciseName: "Barbell Row",
                  prescribedSets: 3,
                  prescribedRepRange: "8-10",
                  prescribedRpe: 8,
                },
              ],
            } as Prisma.InputJsonValue),
      },
      create: {
        userId: user.id,
        calendarWeekId: week.id,
        date: addDays(weekStart, day),
        dayOfWeek: day,
        splitLabel: dayTemplate.split,
        focus: dayTemplate.focus,
        isRestDay: dayTemplate.rest,
        durationMinutes: dayTemplate.rest ? 20 : 45,
        sessionPlan: dayTemplate.rest
          ? Prisma.JsonNull
          : ({
              exercises: [
                {
                  exerciseName: "Back Squat",
                  prescribedSets: 4,
                  prescribedRepRange: "4-6",
                  prescribedRpe: 7.5,
                },
                {
                  exerciseName: "Bench Press",
                  prescribedSets: 4,
                  prescribedRepRange: "5-8",
                  prescribedRpe: 7.5,
                },
                {
                  exerciseName: "Barbell Row",
                  prescribedSets: 3,
                  prescribedRepRange: "8-10",
                  prescribedRpe: 8,
                },
              ],
            } as Prisma.InputJsonValue),
      },
    });
  }

  await prisma.pantryItem.deleteMany({
    where: { userId: user.id },
  });

  const pantrySeeds = [
    { userId: user.id, name: "eggs", quantity: "12" },
    { userId: user.id, name: "oats", quantity: "1 bag" },
    { userId: user.id, name: "chicken breast", quantity: "1 kg" },
    { userId: user.id, name: "rice", quantity: "2 kg" },
    { userId: user.id, name: "banana", quantity: "6" },
  ];

  for (const pantryItem of pantrySeeds) {
    await prisma.pantryItem.create({
      data: pantryItem,
    });
  }

  await prisma.bodyweightLog.create({
    data: {
      userId: user.id,
      date: new Date(),
      weightKg: 82.4,
    },
  });

  await prisma.workoutTemplate.upsert({
    where: {
      id: "demo-template-ppl",
    },
    update: {
      name: "Demo PPL 5-6 days",
      daysPerWeek: goalProfile.frequencyMin ?? 5,
      splitType: SplitType.PPL,
    },
    create: {
      id: "demo-template-ppl",
      userId: user.id,
      name: "Demo PPL 5-6 days",
      splitType: SplitType.PPL,
      daysPerWeek: goalProfile.frequencyMin ?? 5,
      description: "Seeded template for fast product demo",
      template: {
        split: ["Push", "Pull", "Legs", "Push", "Pull", "Legs"],
      },
    },
  });
}

async function main() {
  await seedExercises();
  await seedDemoUser();
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
