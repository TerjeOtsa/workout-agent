import { isAgentOrchestrationEnabled, shouldUseLlmRefinement } from "@/lib/agents/runtime";

export type AgentExecutionModeSummary = {
  badgeLabel: string;
  title: string;
  description: string;
  expectation: string;
  tone: "ai" | "deterministic";
  providerLabel: string;
};

function getProviderLabel(rawProvider: string) {
  if (rawProvider === "nvidia") {
    return "NVIDIA";
  }
  if (rawProvider === "openai") {
    return "OpenAI";
  }
  return "Local";
}

export function getAgentExecutionModeSummary(): AgentExecutionModeSummary {
  const configuredProvider = (process.env.LLM_PROVIDER ?? "mock").toLowerCase();
  const providerLabel = getProviderLabel(configuredProvider);

  if (shouldUseLlmRefinement()) {
    return {
      badgeLabel: `AI help / ${providerLabel}`,
      title: "AI help is on",
      description:
        configuredProvider === "nvidia"
          ? "The app builds the plan with local rules, then lets NVIDIA clean it up."
          : "The app builds the plan with local rules, then lets AI clean it up.",
      expectation: "This can take a few seconds. If it times out, the local planner takes over.",
      tone: "ai",
      providerLabel,
    };
  }

  if (isAgentOrchestrationEnabled()) {
    return {
      badgeLabel: "Local rules",
      title: "Local planning is on",
      description: "The app is using your goals, exercise matches, and safety rules.",
      expectation: "This is the fastest mode.",
      tone: "deterministic",
      providerLabel,
    };
  }

  return {
    badgeLabel: "Fully local",
    title: "Fully local mode",
    description: "Everything stays on this machine.",
    expectation: "No outside model calls.",
    tone: "deterministic",
    providerLabel,
  };
}
