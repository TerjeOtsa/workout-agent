import type { CalendarDayPlan, Exercise, GoalProfile, HealthDocument, PantryItem, User } from "@prisma/client";

export type AgentContext = {
  userId: string;
  now: Date;
};

export type AgentRequestExecution = {
  resultSource: "ai" | "deterministic";
  providerLabel: string;
  attemptedAi: boolean;
  attemptedProviderLabel?: string;
  fallbackUsed: boolean;
  fallbackReason?: string;
};

export type PlannerRequestExecution = {
  overall: AgentRequestExecution;
  steps: {
    intake: AgentRequestExecution;
    scheduler: AgentRequestExecution;
    workoutCoach: AgentRequestExecution;
  };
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
  requestExecution: AgentRequestExecution;
};

export type SchedulerAgentInput = {
  goalProfile: IntakeAgentOutput["goalProfile"];
  weekStartDate: Date;
  critiques?: string[];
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
  requestExecution: AgentRequestExecution;
};

export type WorkoutCoachAgentInput = {
  goalProfile: IntakeAgentOutput["goalProfile"];
  scheduledDays: SchedulerAgentOutput["days"];
  availableExercises: Exercise[];
  ragSnippets: string[];
  critiques?: string[];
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
  requestExecution: AgentRequestExecution;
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
  critiques?: string[];
};

export type SessionTuningAgentOutput = {
  updatedExercises: SessionPlanExerciseContract[];
  summary: string;
  requestExecution: AgentRequestExecution;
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
  mealIdeaQuery?: string;
  generateMealIdeas?: boolean;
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
    estimationMode: "ai" | "deterministic";
    providerLabel: string;
    estimationNote?: string;
    assumptions?: string[];
    parsedItems: unknown;
  };
  mealIdeas?: {
    generationMode: "ai" | "deterministic";
    providerLabel: string;
    query: string;
    note: string;
    pantrySummary: {
      proteins: string[];
      carbs: string[];
      vegetables: string[];
      fruits: string[];
      fats: string[];
      dairy: string[];
      sauces: string[];
      breads: string[];
      staples: string[];
    };
    shoppingListGaps: string[];
    suggestions: Array<{
      key: string;
      title: string;
      summary: string;
      ingredients: string[];
      method: string[];
      tips: string[];
      pantryCoverage: number;
      pantryUsed: string[];
      missingPantryItems: string[];
      tags: string[];
      estimatedMinutes: number;
      mealType: "breakfast" | "lunch" | "dinner" | "snack" | "any";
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
  requestExecution: PlannerRequestExecution;
};
