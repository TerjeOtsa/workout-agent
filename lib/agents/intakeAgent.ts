import { parseGoalText } from "@/lib/parsers/goalParser";
import { BaseAgent } from "@/lib/agents/base";
import type { IntakeAgentInput, IntakeAgentOutput } from "@/lib/agents/contracts";
import {
  aiExecution,
  configuredLlmProviderLabel,
  deterministicExecution,
  normalizeProviderLabel,
} from "@/lib/agents/execution";
import { getLlmProvider, loadPrompt } from "@/lib/llm/config";
import { shouldUseLlmRefinement } from "@/lib/agents/runtime";

export class IntakeAgent extends BaseAgent<IntakeAgentInput, IntakeAgentOutput> {
  constructor() {
    super("IntakeAgent");
  }

  async execute(_userId: string, input: IntakeAgentInput): Promise<IntakeAgentOutput> {
    const parsed = parseGoalText(input.rawText);
    const refinements: string[] = [];
    let requestExecution = deterministicExecution();

    const shouldRefine = shouldUseLlmRefinement();
    if (shouldRefine) {
      try {
        const provider = getLlmProvider();
        const systemPrompt = await loadPrompt("intake-agent.md");
        const llmResponse = await provider.generate({
          systemPrompt,
          userPrompt: `User goal text:\n${input.rawText}\n\nReturn concise refinement notes only.`,
          temperature: 0.1,
          maxOutputTokens: 220,
          responseFormat: { type: "text" },
        });
        requestExecution = aiExecution(normalizeProviderLabel(llmResponse.provider));
        refinements.push(`LLM(${llmResponse.provider}): ${llmResponse.text.slice(0, 240)}`);
      } catch (error) {
        requestExecution = deterministicExecution({
          attemptedAi: true,
          attemptedProviderLabel: configuredLlmProviderLabel(),
          fallbackUsed: true,
          fallbackReason: error instanceof Error ? error.message : "Unknown AI provider error.",
        });
        refinements.push(`LLM refinement unavailable: ${error instanceof Error ? error.message : "unknown error"}`);
      }
    }

    if (input.rawText.toLowerCase().includes("focus on legs")) {
      refinements.push("Leg emphasis requested.");
    }

    return {
      goalProfile: parsed,
      refinements,
      requestExecution,
    };
  }
}
