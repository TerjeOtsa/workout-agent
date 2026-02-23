import type { CalendarDayPlan, Exercise, GoalProfile, HealthDocument, PantryItem, User } from "@prisma/client";

export type AgentContext = {
  userId: string;
  now: Date;
};

export type IntakeAgentInput = {
  rawText: string;
};

export type IntakeAgentOutput = {
  goalProfile: {
    frequencyMin: number | null;
    frequencyMax: number | null;
    preferredSplit: "PPL" | "UPPER_LOWER" | "FULL_BODY" | "CUSTOM" | null;
    equipment: string[];
    sessionMinutes: number | null;
    primaryGoals: string[];
    focusAreas: string[];
    likedExercises: string[];
    dislikedExercises: string[];
    injuries: string[];
    painMentions: string[];
    rawText: string;
  };
  refinements: string[];
};

export type SchedulerAgentInput = {
  goalProfile: IntakeAgentOutput["goalProfile"];
  weekStartDate: Date;
};

export type SchedulerAgentOutput = {
  days: Array<{
    dayOfWeek: number;
    date: Date;
    splitLabel: string;
    focus: string;
    isRestDay: boolean;
    durationMinutes: number;
  }>;
};

export type WorkoutCoachAgentInput = {
  goalProfile: IntakeAgentOutput["goalProfile"];
  scheduledDays: SchedulerAgentOutput["days"];
  availableExercises: Exercise[];
  ragSnippets: string[];
};

export type WorkoutCoachAgentOutput = {
  dayPlans: Array<{
    dayOfWeek: number;
    exercises: Array<{
      exerciseName: string;
      prescribedSets: number;
      prescribedRepRange: string;
      prescribedRpe: number;
      notes?: string;
    }>;
  }>;
};

export type SessionPlanExerciseContract = {
  exerciseName: string;
  prescribedSets: number;
  prescribedRepRange: string;
  prescribedRpe: number;
  notes?: string;
};

export type SessionTuningAgentInput = {
  instruction: string;
  splitLabel?: string | null;
  focus?: string | null;
  currentExercises: SessionPlanExerciseContract[];
  availableExercises: Exercise[];
};

export type SessionTuningAgentOutput = {
  updatedExercises: SessionPlanExerciseContract[];
  summary: string;
};

export type PainSafetyAgentInput = {
  symptomText: string;
  severity: number;
  location: string;
  exerciseName?: string | null;
};

export type PainSafetyAgentOutput = {
  redFlags: string[];
  guidance: string;
  modifications: string[];
  shouldEscalate: boolean;
};

export type ProgressiveOverloadAgentInput = {
  userId: string;
};

export type ProgressiveOverloadAgentOutput = {
  recommendations: Array<{
    exerciseName: string;
    currentLoadKg: number;
    nextLoadKg: number;
    nextSets: number;
    action: string;
    reason: string;
    confidenceScore: number;
    confidenceBand: "low" | "medium" | "high";
    clarifyingQuestions?: string[];
  }>;
  readinessMessage?: string;
};

export type NutritionAgentInput = {
  rawText?: string;
  pantryItems?: PantryItem[];
  user: User;
  goalProfile?: GoalProfile | null;
};

export type NutritionAgentOutput = {
  caloriesTarget: number;
  mealLog?: {
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    confidence: number;
    parsedItems: unknown;
  };
  mealPlan?: {
    weeklyPlan: Array<{
      day: string;
      meals: {
        breakfast: { name: string; recipeKey: string };
        lunch: { name: string; recipeKey: string };
        dinner: { name: string; recipeKey: string };
        snack: { name: string; recipeKey: string };
      };
    }>;
    shoppingListGaps: string[];
    recipes: Array<{
      key: string;
      title: string;
      ingredients: string[];
      method: string[];
      tips: string[];
    }>;
  };
};

export type DocumentRagAgentInput = {
  query: string;
  documents: HealthDocument[];
};

export type DocumentRagAgentOutput = {
  snippets: string[];
};

export type AnalyticsAgentInput = {
  sessions: Array<{
    date: Date;
    adherenceScore: number | null;
    fatigueScore: number | null;
  }>;
  bodyweight: Array<{
    date: Date;
    weightKg: number;
  }>;
};

export type AnalyticsAgentOutput = {
  adherenceTrend: number;
  fatigueTrend: number;
  bodyweightDelta: number;
  summary: string;
};

export type OnboardingPipelineResult = {
  goalProfile: IntakeAgentOutput["goalProfile"];
  scheduler: SchedulerAgentOutput;
  workouts: WorkoutCoachAgentOutput;
  week: CalendarDayPlan[];
};
