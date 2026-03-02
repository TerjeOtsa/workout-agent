import type { AgentRequestExecution, PlannerRequestExecution } from "@/lib/agents/contracts";

export type ExecutionStatusSummary = {
  tone: "ai" | "fallback" | "local";
  badgeLabel: string;
  title: string;
  detail: string;
  lines?: string[];
};

export function normalizeProviderLabel(provider: string | undefined) {
  const normalized = (provider ?? "").trim().toLowerCase();
  if (normalized === "nvidia") {
    return "NVIDIA";
  }
  if (normalized === "openai") {
    return "OpenAI";
  }
  if (normalized === "mock") {
    return "Mock";
  }
  return provider?.trim() || "Local rules";
}

export function configuredLlmProviderLabel() {
  return normalizeProviderLabel(process.env.LLM_PROVIDER ?? "mock");
}

export function deterministicExecution(options?: {
  attemptedAi?: boolean;
  attemptedProviderLabel?: string;
  fallbackUsed?: boolean;
  fallbackReason?: string;
}): AgentRequestExecution {
  return {
    resultSource: "deterministic",
    providerLabel: "Local rules",
    attemptedAi: options?.attemptedAi ?? false,
    attemptedProviderLabel: options?.attemptedProviderLabel,
    fallbackUsed: options?.fallbackUsed ?? false,
    fallbackReason: options?.fallbackReason?.trim() || undefined,
  };
}

export function aiExecution(providerLabel?: string): AgentRequestExecution {
  return {
    resultSource: "ai",
    providerLabel: normalizeProviderLabel(providerLabel),
    attemptedAi: true,
    attemptedProviderLabel: normalizeProviderLabel(providerLabel),
    fallbackUsed: false,
  };
}

export function buildPlannerExecution(
  steps: PlannerRequestExecution["steps"],
): PlannerRequestExecution {
  const stepList = [steps.intake, steps.scheduler, steps.workoutCoach];
  const aiSteps = stepList.filter((step) => step.resultSource === "ai").length;
  const fallbackSteps = stepList.filter((step) => step.fallbackUsed).length;
  const attemptedAi = stepList.some((step) => step.attemptedAi);
  const attemptedProviderLabel =
    stepList.find((step) => step.attemptedProviderLabel)?.attemptedProviderLabel ?? undefined;

  let overall: AgentRequestExecution;
  if (aiSteps > 0) {
    overall = {
      resultSource: "ai",
      providerLabel: stepList.find((step) => step.resultSource === "ai")?.providerLabel ?? "Local rules",
      attemptedAi,
      attemptedProviderLabel,
      fallbackUsed: fallbackSteps > 0,
      fallbackReason:
        fallbackSteps > 0
          ? `${fallbackSteps} planner step${fallbackSteps === 1 ? "" : "s"} used local fallback.`
          : undefined,
    };
  } else if (fallbackSteps > 0) {
    overall = deterministicExecution({
      attemptedAi: true,
      attemptedProviderLabel,
      fallbackUsed: true,
      fallbackReason:
        stepList.find((step) => step.fallbackReason)?.fallbackReason ??
        `${fallbackSteps} planner step${fallbackSteps === 1 ? "" : "s"} used local fallback.`,
    });
  } else {
    overall = deterministicExecution();
  }

  return {
    overall,
    steps,
  };
}

export function describeRequestExecution(execution: AgentRequestExecution): ExecutionStatusSummary {
  if (execution.resultSource === "ai") {
    return {
      tone: execution.fallbackUsed ? "fallback" : "ai",
      badgeLabel: execution.fallbackUsed ? "Mixed result" : "AI used",
      title: execution.fallbackUsed
        ? `AI was used, but part of this result fell back to local rules`
        : `AI handled this result with ${execution.providerLabel}`,
      detail:
        execution.fallbackReason ??
        `${execution.providerLabel} returned a usable result for this request.`,
    };
  }

  if (execution.fallbackUsed) {
    const provider = execution.attemptedProviderLabel ?? "the AI provider";
    return {
      tone: "fallback",
      badgeLabel: "Local fallback",
      title: `This result used local fallback`,
      detail:
        execution.fallbackReason ??
        `${provider} did not return a usable result, so local rules finished the request.`,
    };
  }

  return {
    tone: "local",
    badgeLabel: "Local rules",
    title: "This result was built locally",
    detail: "AI was not used for this request.",
  };
}

export function describePlannerExecution(execution: PlannerRequestExecution): ExecutionStatusSummary {
  const aiSteps = Object.entries(execution.steps)
    .filter(([, step]) => step.resultSource === "ai")
    .map(([step]) => step);
  const fallbackSteps = Object.entries(execution.steps)
    .filter(([, step]) => step.fallbackUsed)
    .map(([step]) => step);

  const stepNames = {
    intake: "intake",
    scheduler: "week layout",
    workoutCoach: "session design",
  } as const;

  const lines = Object.entries(execution.steps).map(([key, step]) => {
    const label = stepNames[key as keyof typeof stepNames];
    const base =
      step.resultSource === "ai"
        ? `${label}: AI used (${step.providerLabel})`
        : step.fallbackUsed
          ? `${label}: local fallback`
          : `${label}: local rules`;
    return step.fallbackReason ? `${base} - ${step.fallbackReason}` : base;
  });

  if (aiSteps.length === 3 && fallbackSteps.length === 0) {
    return {
      tone: "ai",
      badgeLabel: "AI used",
      title: `AI handled this week build`,
      detail: `${execution.overall.providerLabel} was used for intake, layout, and session design.`,
      lines,
    };
  }

  if (aiSteps.length > 0) {
    return {
      tone: "fallback",
      badgeLabel: "Mixed result",
      title: "This week build used AI and local fallback",
      detail: `${execution.overall.providerLabel} handled ${aiSteps.length} of 3 planner steps. Local fallback handled ${fallbackSteps.length} step${fallbackSteps.length === 1 ? "" : "s"}.`,
      lines,
    };
  }

  if (fallbackSteps.length > 0) {
    const provider = execution.overall.attemptedProviderLabel ?? "the AI provider";
    return {
      tone: "fallback",
      badgeLabel: "Local fallback",
      title: "This week build fell back to local rules",
      detail: `${provider} did not return a usable planner response, so the week was built locally.`,
      lines,
    };
  }

  return {
    tone: "local",
    badgeLabel: "Local rules",
    title: "This week build used local rules",
    detail: "AI was not used for this build.",
    lines,
  };
}
