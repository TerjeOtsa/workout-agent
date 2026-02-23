export type LlmGenerateInput = {
  systemPrompt: string;
  userPrompt: string;
  temperature?: number;
  maxOutputTokens?: number;
  responseFormat?:
    | {
        type: "text";
      }
    | {
        type: "json_object";
      }
    | {
        type: "json_schema";
        schemaName: string;
        schema: Record<string, unknown>;
        strict?: boolean;
      };
};

export type LlmGenerateOutput = {
  text: string;
  model: string;
  provider: string;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
  latencyMs?: number;
};

export interface LlmProvider {
  generate(input: LlmGenerateInput): Promise<LlmGenerateOutput>;
}
