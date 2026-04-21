import { Prisma, SessionStatus, SplitType } from "@prisma/client";
import { addDays, format, startOfDay } from "date-fns";
import { prisma } from "@/lib/prisma";
import { IntakeAgent } from "@/lib/agents/intakeAgent";
import { buildWeekSchedule, SchedulerAgent } from "@/lib/agents/schedulerAgent";
import { buildWorkoutDayPlansDeterministic, WorkoutCoachAgent } from "@/lib/agents/workoutCoachAgent";
import { ProgressiveOverloadAgent } from "@/lib/agents/progressiveOverloadAgent";
import { evaluatePainSafety, PainSafetyAgent } from "@/lib/agents/painSafetyAgent";
import { NutritionAgent, runNutritionDeterministic } from "@/lib/agents/nutritionAgent";
import { DocumentRagAgent, retrieveDocumentSnippets } from "@/lib/agents/documentRagAgent";
import { AnalyticsAgent, summarizeAnalytics } from "@/lib/agents/analyticsAgent";
import { SessionTuningAgent, tuneSessionPlanDeterministic } from "@/lib/agents/sessionTuningAgent";
import { buildPlannerExecution, deterministicExecution } from "@/lib/agents/execution";
import type { OnboardingPipelineResult } from "@/lib/agents/contracts";
import { isAgentOrchestrationEnabled } from "@/lib/agents/runtime";
import { parseGoalText } from "@/lib/parsers/goalParser";

type GoalProfileOverrides = Partial<{
  frequencyMin: number | null;
  frequencyMax: number | null;
  preferredSplit: OnboardingPipelineResult["goalProfile"]["preferredSplit"];
  sessionMinutes: number | null;
  equipment: string[];
  primaryGoals: string[];
  focusAreas: string[];
  likedExercises: string[];
  dislikedExercises: string[];
  injuries: string[];
  painMentions: string[];
}>;

function buildLayoutFeedback(
  days: Array<{
    date: Date;
    splitLabel: string;
    isRestDay: boolean;
    durationMinutes: number;
  }>,
) {
  const compact = days
    .map((day) =>
      day.isRestDay
        ? `${format(day.date, "EEE")}: Rest`
        : `${format(day.date, "EEE")}: ${day.splitLabel} (${day.durationMinutes}m)`,
    )
    .join(" | ");
  return `Weekly layout: ${compact}`;
}

function buildConstraintFeedback(goalProfile: {
  frequencyMin: number | null;
  frequencyMax: number | null;
  preferredSplit: string | null;
  sessionMinutes: number | null;
  equipment: string[];
  primaryGoals: string[];
  focusAreas: string[];
  likedExercises: string[];
  dislikedExercises: string[];
  rawText: string;
}) {
  const frequency =
    goalProfile.frequencyMin && goalProfile.frequencyMax
      ? `${goalProfile.frequencyMin}-${goalProfile.frequencyMax} days/week`
      : goalProfile.frequencyMin
        ? `${goalProfile.frequencyMin} days/week`
        : "auto frequency";
  const split = goalProfile.preferredSplit ?? "auto split";
  const duration = goalProfile.sessionMinutes ? `${goalProfile.sessionMinutes} minutes` : "default session length";
  const equipment = goalProfile.equipment.length > 0 ? goalProfile.equipment.join(", ") : "no equipment constraints";
  const goals = goalProfile.primaryGoals.length > 0 ? goalProfile.primaryGoals.join(", ") : "general fitness";
  const focus = goalProfile.focusAreas.length > 0 ? goalProfile.focusAreas.join(", ") : "no special focus area";
  const likes =
    goalProfile.likedExercises.length > 0 ? goalProfile.likedExercises.join(", ") : "no preferred exercises";
  const dislikes =
    goalProfile.dislikedExercises.length > 0 ? goalProfile.dislikedExercises.join(", ") : "no disliked exercises";
  const promptPreview = goalProfile.rawText.trim().replace(/\s+/g, " ").slice(0, 160);

  return `Applied intake: frequency=${frequency}; split=${split}; session=${duration}; equipment=${equipment}; goals=${goals}; focus=${focus}; preferred=${likes}; avoid=${dislikes}; prompt="${promptPreview}".`;
}

function normalizeList(values: string[]) {
  return Array.from(
    new Set(
      values
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean),
    ),
  );
}

function applyGoalOverrides(
  goalProfile: OnboardingPipelineResult["goalProfile"],
  overrides?: GoalProfileOverrides,
): OnboardingPipelineResult["goalProfile"] {
  if (!overrides) {
    return goalProfile;
  }

  const merged = { ...goalProfile };

  if (typeof overrides.frequencyMin === "number") {
    merged.frequencyMin = Math.max(1, Math.min(7, Math.floor(overrides.frequencyMin)));
  }
  if (typeof overrides.frequencyMax === "number") {
    merged.frequencyMax = Math.max(1, Math.min(7, Math.floor(overrides.frequencyMax)));
  }
  if (merged.frequencyMin !== null && merged.frequencyMax !== null && merged.frequencyMax < merged.frequencyMin) {
    const temp = merged.frequencyMin;
    merged.frequencyMin = merged.frequencyMax;
    merged.frequencyMax = temp;
  }
  if (overrides.preferredSplit !== undefined) {
    merged.preferredSplit = overrides.preferredSplit;
  }
  if (typeof overrides.sessionMinutes === "number") {
    merged.sessionMinutes = Math.max(20, Math.min(180, Math.floor(overrides.sessionMinutes)));
  }
  if (overrides.equipment && overrides.equipment.length > 0) {
    merged.equipment = normalizeList(overrides.equipment);
  }
  if (overrides.primaryGoals && overrides.primaryGoals.length > 0) {
    merged.primaryGoals = normalizeList(overrides.primaryGoals);
  }
  if (overrides.focusAreas && overrides.focusAreas.length > 0) {
    merged.focusAreas = normalizeList(overrides.focusAreas);
  }
  if (overrides.likedExercises && overrides.likedExercises.length > 0) {
    merged.likedExercises = normalizeList(overrides.likedExercises);
  }
  if (overrides.dislikedExercises && overrides.dislikedExercises.length > 0) {
    merged.dislikedExercises = normalizeList(overrides.dislikedExercises);
  }
  if (overrides.injuries && overrides.injuries.length > 0) {
    merged.injuries = normalizeList(overrides.injuries);
  }
  if (overrides.painMentions && overrides.painMentions.length > 0) {
    merged.painMentions = normalizeList(overrides.painMentions);
  }

  return merged;
}

function hasGoalOverrides(overrides?: GoalProfileOverrides) {
  if (!overrides) {
    return false;
  }
  return Object.values(overrides).some((value) => {
    if (Array.isArray(value)) {
      return value.length > 0;
    }
    return value !== undefined && value !== null;
  });
}

function clampDurationWeeks(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return 1;
  }
  return Math.max(1, Math.min(16, Math.floor(value)));
}

function parseDurationWeeksFromStructuredGoal(structuredGoal: Prisma.JsonValue | null | undefined) {
  if (!structuredGoal || typeof structuredGoal !== "object" || Array.isArray(structuredGoal)) {
    return 1;
  }
  const rawDurationWeeks = (structuredGoal as Record<string, unknown>).durationWeeks;
  return typeof rawDurationWeeks === "number" ? clampDurationWeeks(rawDurationWeeks) : 1;
}

export class AgentOrchestrator {
  private intake = new IntakeAgent();
  private scheduler = new SchedulerAgent();
  private workoutCoach = new WorkoutCoachAgent();
  private overload = new ProgressiveOverloadAgent();
  private painSafety = new PainSafetyAgent();
  private nutrition = new NutritionAgent();
  private documentRag = new DocumentRagAgent();
  private analytics = new AnalyticsAgent();
  private sessionTuning = new SessionTuningAgent();

  async runOnboarding(
    userId: string,
    rawText: string,
    options?: {
      referenceDate?: Date;
      structuredOverrides?: GoalProfileOverrides;
      durationWeeks?: number;
    },
  ): Promise<OnboardingPipelineResult> {
    const agentModeEnabled = isAgentOrchestrationEnabled();
    const weekStartDate = startOfDay(options?.referenceDate ?? new Date());
    const generatedAtIso = new Date().toISOString();
    const durationWeeks = clampDurationWeeks(options?.durationWeeks ?? 1);

    const activeCritiques = await prisma.planCritique.findMany({
      where: { userId, isActive: true },
      select: { text: true },
      orderBy: { createdAt: "asc" },
    });
    const critiqueTexts = activeCritiques.map((c) => c.text);

    const docs = await prisma.healthDocument.findMany({ where: { userId } });
    const baseIntakeResult = agentModeEnabled
      ? await this.intake.run(userId, { rawText })
      : {
          goalProfile: parseGoalText(rawText),
          refinements: ["Agent orchestration disabled: deterministic parser path used."],
          requestExecution: deterministicExecution(),
        };
    const intakeResult = {
      ...baseIntakeResult,
      goalProfile: applyGoalOverrides(baseIntakeResult.goalProfile, options?.structuredOverrides),
      refinements: [
        ...baseIntakeResult.refinements,
        ...(hasGoalOverrides(options?.structuredOverrides)
          ? ["Structured input overrides applied from onboarding confirmation."]
          : []),
      ],
    };
    const rag = agentModeEnabled
      ? await this.documentRag.run(userId, {
          query: rawText,
          documents: docs,
        })
      : {
          snippets: retrieveDocumentSnippets({
            query: rawText,
            documents: docs,
          }),
        };
    const schedulerResult = agentModeEnabled
      ? await this.scheduler.run(userId, {
          goalProfile: intakeResult.goalProfile,
          weekStartDate,
          critiques: critiqueTexts,
        })
      : {
          days: buildWeekSchedule({
            goalProfile: intakeResult.goalProfile,
            weekStartDate,
          }),
          requestExecution: deterministicExecution(),
        };
    const availableExercises = await prisma.exercise.findMany();
    const workouts = agentModeEnabled
      ? await this.workoutCoach.run(userId, {
          goalProfile: intakeResult.goalProfile,
          scheduledDays: schedulerResult.days,
          availableExercises,
          ragSnippets: rag.snippets,
          critiques: critiqueTexts,
        })
      : {
          dayPlans: buildWorkoutDayPlansDeterministic({
            goalProfile: intakeResult.goalProfile,
            scheduledDays: schedulerResult.days,
            availableExercises,
            ragSnippets: rag.snippets,
          }),
          requestExecution: deterministicExecution(),
        };
    const requestExecution = buildPlannerExecution({
      intake: intakeResult.requestExecution,
      scheduler: schedulerResult.requestExecution,
      workoutCoach: workouts.requestExecution,
    });
    const layoutFeedback = buildLayoutFeedback(schedulerResult.days);
    const constraintFeedback = buildConstraintFeedback(intakeResult.goalProfile);

    const needsPtFeedback =
      intakeResult.goalProfile.injuries.length > 0 || intakeResult.goalProfile.painMentions.length > 0;
    const ptSafetyInput = {
      symptomText: rawText,
      severity: needsPtFeedback ? 4 : 1,
      location:
        intakeResult.goalProfile.painMentions[0] ??
        intakeResult.goalProfile.injuries[0] ??
        "general training",
    };
    const ptSafety = agentModeEnabled
      ? await this.painSafety.run(userId, ptSafetyInput)
      : evaluatePainSafety(ptSafetyInput);
    const ptFeedback = needsPtFeedback
      ? `PT safety note: ${ptSafety.guidance}`
      : "PT safety note: no major symptom flags in your intake. We will keep progression conservative and monitor pain feedback each session.";

    await prisma.$transaction(async (tx) => {
      await tx.goalProfile.updateMany({
        where: { userId, isActive: true },
        data: { isActive: false },
      });

      await tx.goalProfile.create({
        data: {
          userId,
          rawText,
          frequencyMin: intakeResult.goalProfile.frequencyMin,
          frequencyMax: intakeResult.goalProfile.frequencyMax,
          preferredSplit: intakeResult.goalProfile.preferredSplit
            ? (intakeResult.goalProfile.preferredSplit as SplitType)
            : null,
          equipment: intakeResult.goalProfile.equipment,
          sessionMinutes: intakeResult.goalProfile.sessionMinutes,
          primaryGoals: intakeResult.goalProfile.primaryGoals,
          likedExercises: intakeResult.goalProfile.likedExercises,
          dislikedExercises: intakeResult.goalProfile.dislikedExercises,
          injuries: intakeResult.goalProfile.injuries,
          painMentions: intakeResult.goalProfile.painMentions,
          structuredGoal: {
            ...intakeResult.goalProfile,
            refinements: intakeResult.refinements,
            layoutFeedback,
            constraintFeedback,
            ptFeedback,
            durationWeeks,
            generatedAt: generatedAtIso,
            requestExecution,
          },
        },
      });
    });

    // Create a TrainingProgram if generating more than one week
    let programId: string | undefined;
    if (durationWeeks > 1) {
      const program = await prisma.trainingProgram.create({
        data: { userId, weekCount: durationWeeks },
      });
      programId = program.id;
    }

    const week = await prisma.calendarWeek.upsert({
      where: {
        userId_startDate: {
          userId,
          startDate: weekStartDate,
        },
      },
      create: {
        userId,
        startDate: weekStartDate,
        programId: programId ?? null,
        weekNumber: programId ? 1 : null,
        notes: `${constraintFeedback}\n${layoutFeedback}\n${ptFeedback}\nGenerated: ${generatedAtIso}`,
      },
      update: {
        updatedAt: new Date(),
        programId: programId ?? null,
        weekNumber: programId ? 1 : null,
        notes: `${constraintFeedback}\n${layoutFeedback}\n${ptFeedback}\nGenerated: ${generatedAtIso}`,
      },
    });

    const dayPlanCreates = schedulerResult.days.map((day) => {
      const coachPlan = workouts.dayPlans.find((plan) => plan.dayOfWeek === day.dayOfWeek);
      return prisma.calendarDayPlan.upsert({
        where: {
          calendarWeekId_dayOfWeek: {
            calendarWeekId: week.id,
            dayOfWeek: day.dayOfWeek,
          },
        },
        create: {
          userId,
          calendarWeekId: week.id,
          date: day.date,
          dayOfWeek: day.dayOfWeek,
          splitLabel: day.splitLabel,
          focus: day.focus,
          durationMinutes: day.durationMinutes,
          isRestDay: day.isRestDay,
          sessionPlan: coachPlan
            ? ({
                exercises: coachPlan.exercises,
                requestExecution: workouts.requestExecution,
              } as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        },
        update: {
          date: day.date,
          splitLabel: day.splitLabel,
          focus: day.focus,
          durationMinutes: day.durationMinutes,
          isRestDay: day.isRestDay,
          sessionPlan: coachPlan
            ? ({
                exercises: coachPlan.exercises,
                requestExecution: workouts.requestExecution,
              } as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        },
      });
    });

    const dayPlans = await Promise.all(dayPlanCreates);

    // For multi-week programs, copy week 1 structure to future weeks
    if (programId && durationWeeks > 1) {
      const week1DayPlans = await prisma.calendarDayPlan.findMany({
        where: { calendarWeekId: week.id },
        orderBy: { dayOfWeek: "asc" },
      });

      for (let weekNum = 2; weekNum <= durationWeeks; weekNum++) {
        const futureStartDate = addDays(weekStartDate, 7 * (weekNum - 1));
        const futureWeek = await prisma.calendarWeek.upsert({
          where: { userId_startDate: { userId, startDate: futureStartDate } },
          create: {
            userId,
            programId,
            weekNumber: weekNum,
            startDate: futureStartDate,
            notes: `Week ${weekNum} of ${durationWeeks}`,
          },
          update: {
            programId,
            weekNumber: weekNum,
            updatedAt: new Date(),
          },
        });

        await Promise.all(
          week1DayPlans.map((dp) =>
            prisma.calendarDayPlan.upsert({
              where: {
                calendarWeekId_dayOfWeek: {
                  calendarWeekId: futureWeek.id,
                  dayOfWeek: dp.dayOfWeek,
                },
              },
              create: {
                userId,
                calendarWeekId: futureWeek.id,
                date: addDays(futureStartDate, dp.dayOfWeek),
                dayOfWeek: dp.dayOfWeek,
                splitLabel: dp.splitLabel,
                focus: dp.focus,
                durationMinutes: dp.durationMinutes,
                isRestDay: dp.isRestDay,
                sessionPlan: dp.sessionPlan as Prisma.InputJsonValue ?? Prisma.JsonNull,
              },
              update: {
                date: addDays(futureStartDate, dp.dayOfWeek),
                splitLabel: dp.splitLabel,
                focus: dp.focus,
                durationMinutes: dp.durationMinutes,
                isRestDay: dp.isRestDay,
                sessionPlan: dp.sessionPlan as Prisma.InputJsonValue ?? Prisma.JsonNull,
                sessionStatus: SessionStatus.PLANNED,
              },
            }),
          ),
        );
      }
    }

    return {
      goalProfile: intakeResult.goalProfile,
      scheduler: schedulerResult,
      workouts,
      week: dayPlans,
      requestExecution,
    };
  }

  async regenerateFromCurrentDate(userId: string) {
    const goal = await prisma.goalProfile.findFirst({
      where: { userId, isActive: true },
      orderBy: { createdAt: "desc" },
      select: { rawText: true, structuredGoal: true },
    });
    if (!goal) {
      return null;
    }
    return this.runOnboarding(userId, goal.rawText, {
      referenceDate: new Date(),
      durationWeeks: parseDurationWeeksFromStructuredGoal(goal.structuredGoal),
    });
  }

  async runProgressiveOverload(userId: string) {
    return this.overload.run(userId, { userId });
  }

  async runPainSafety(
    userId: string,
    input: { symptomText: string; severity: number; location: string; exerciseName?: string | null },
  ) {
    const rag = await this.runRag(userId, `${input.location} ${input.symptomText}`);
    const enrichedSymptomText =
      rag.snippets.length > 0 ? `${input.symptomText}\nRelevant doc note: ${rag.snippets[0]}` : input.symptomText;
    const payload = {
      ...input,
      symptomText: enrichedSymptomText,
    };
    if (!isAgentOrchestrationEnabled()) {
      return evaluatePainSafety(payload);
    }
    return this.painSafety.run(userId, payload);
  }

  async runNutrition(userId: string, rawText?: string) {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const pantryItems = await prisma.pantryItem.findMany({ where: { userId } });
    const goalProfile = await prisma.goalProfile.findFirst({
      where: { userId, isActive: true },
      orderBy: { createdAt: "desc" },
    });

    const payload = {
      user,
      rawText,
      pantryItems,
      goalProfile,
      generateMealIdeas: false,
    };

    if (!isAgentOrchestrationEnabled()) {
      return runNutritionDeterministic(payload);
    }
    return this.nutrition.run(userId, payload);
  }

  async runMealIdeas(userId: string, mealIdeaQuery?: string) {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const pantryItems = await prisma.pantryItem.findMany({ where: { userId } });
    const goalProfile = await prisma.goalProfile.findFirst({
      where: { userId, isActive: true },
      orderBy: { createdAt: "desc" },
    });

    const payload = {
      user,
      pantryItems,
      goalProfile,
      mealIdeaQuery,
      generateMealIdeas: true,
    };

    if (!isAgentOrchestrationEnabled()) {
      return runNutritionDeterministic(payload);
    }
    return this.nutrition.run(userId, payload);
  }

  async runRag(userId: string, query: string) {
    const docs = await prisma.healthDocument.findMany({ where: { userId } });
    const payload = {
      query,
      documents: docs,
    };
    if (!isAgentOrchestrationEnabled()) {
      return {
        snippets: retrieveDocumentSnippets(payload),
      };
    }
    return this.documentRag.run(userId, payload);
  }

  async runAnalytics(userId: string) {
    const [sessions, bodyweight] = await Promise.all([
      prisma.workoutSession.findMany({
        where: { userId },
        select: { date: true, adherenceScore: true, fatigueScore: true },
        orderBy: { date: "asc" },
        take: 30,
      }),
      prisma.bodyweightLog.findMany({
        where: { userId },
        select: { date: true, weightKg: true },
        orderBy: { date: "asc" },
        take: 30,
      }),
    ]);

    const payload = {
      sessions,
      bodyweight,
    };
    if (!isAgentOrchestrationEnabled()) {
      return summarizeAnalytics(payload);
    }
    return this.analytics.run(userId, payload);
  }

  async runSessionTuning(
    userId: string,
    input: {
      instruction: string;
      splitLabel?: string | null;
      focus?: string | null;
      currentExercises: Array<{
        exerciseName: string;
        prescribedSets: number;
        prescribedRepRange: string;
        prescribedRpe: number;
        notes?: string;
      }>;
    },
  ) {
    const activeCritiques = await prisma.planCritique.findMany({
      where: { userId, isActive: true },
      select: { text: true },
      orderBy: { createdAt: "asc" },
    });
    const availableExercises = await prisma.exercise.findMany();
    const payload = {
      ...input,
      availableExercises,
      critiques: activeCritiques.map((critique) => critique.text),
    };
    if (!isAgentOrchestrationEnabled()) {
      return tuneSessionPlanDeterministic(payload);
    }
    return this.sessionTuning.run(userId, payload);
  }

  async runWeekTuning(userId: string, weekId: string, instruction: string) {
    const dayPlans = await prisma.calendarDayPlan.findMany({
      where: {
        calendarWeekId: weekId,
        userId,
        isRestDay: false,
        sessionStatus: SessionStatus.PLANNED,
        workoutSessions: { none: {} },
      },
    });

    if (dayPlans.length === 0) {
      return { updated: 0, summary: "No unstarted training days found in this week." };
    }

    const availableExercises = await prisma.exercise.findMany();

    const results = await Promise.all(
      dayPlans.map(async (dp) => {
        const currentExercises = (
          dp.sessionPlan &&
          typeof dp.sessionPlan === "object" &&
          "exercises" in dp.sessionPlan &&
          Array.isArray((dp.sessionPlan as Record<string, unknown>).exercises)
            ? (dp.sessionPlan as Record<string, unknown>).exercises
            : []
        ) as Array<{
          exerciseName: string;
          prescribedSets: number;
          prescribedRepRange: string;
          prescribedRpe: number;
          notes?: string;
        }>;

        const tuned = await this.runSessionTuning(userId, {
          instruction,
          splitLabel: dp.splitLabel,
          focus: dp.focus,
          currentExercises,
        });

        const existingMeta =
          dp.sessionPlan && typeof dp.sessionPlan === "object"
            ? (dp.sessionPlan as Record<string, unknown>)
            : {};

        await prisma.calendarDayPlan.updateMany({
          where: { id: dp.id, userId },
          data: {
            sessionPlan: {
              ...existingMeta,
              exercises: tuned.updatedExercises,
              tuningSummary: tuned.summary,
              requestExecution: tuned.requestExecution,
              lastTunedInstruction: instruction,
            } as Prisma.InputJsonValue,
          },
        });

        return tuned.summary;
      }),
    );

    return { updated: results.length, summary: results[0] ?? "Done." };
  }
}

export const agentOrchestrator = new AgentOrchestrator();
