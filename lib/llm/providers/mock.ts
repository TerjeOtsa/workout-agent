import type { LlmGenerateInput, LlmGenerateOutput, LlmProvider } from "@/lib/llm/types";

export class MockLlmProvider implements LlmProvider {
  async generate(input: LlmGenerateInput): Promise<LlmGenerateOutput> {
    const forceJson = input.responseFormat?.type === "json_object" || input.responseFormat?.type === "json_schema";
    if (forceJson) {
      return {
        provider: "mock",
        model: "mock-llm-v1",
        text: "{}",
      };
    }

    return {
      provider: "mock",
      model: "mock-llm-v1",
      text: JSON.stringify(
        {
          note: "Mock provider response",
          summary: input.userPrompt.slice(0, 240),
        },
        null,
        2,
      ),
    };
  }
}
