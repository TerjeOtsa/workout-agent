import { z } from "zod";
import {
  aiExecution,
  configuredLlmProviderLabel,
  deterministicExecution,
  normalizeProviderLabel,
} from "@/lib/agents/execution";
import type { AgentRequestExecution } from "@/lib/agents/contracts";
import { getLlmProvider, loadPrompt } from "@/lib/llm/config";

function extractJsonCandidate(text: string) {
  const trimmed = text.trim();
  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return trimmed;
  }

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    return fenced[1].trim();
  }

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }

  return null;
}

export async function generateStructuredOutput<T>({
  promptFileName,
  userPrompt,
  schema,
  temperature = 0.2,
  maxOutputTokens = 1400,
}: {
  promptFileName: string;
  userPrompt: string;
  schema: z.ZodType<T>;
  temperature?: number;
  maxOutputTokens?: number;
}) {
  const result = await generateStructuredOutputWithTrace({
    promptFileName,
    userPrompt,
    schema,
    temperature,
    maxOutputTokens,
  });
  return result.data;
}

export async function generateStructuredOutputWithTrace<T>({
  promptFileName,
  userPrompt,
  schema,
  temperature = 0.2,
  maxOutputTokens = 1400,
}: {
  promptFileName: string;
  userPrompt: string;
  schema: z.ZodType<T>;
  temperature?: number;
  maxOutputTokens?: number;
}): Promise<{ data: T | null; requestExecution: AgentRequestExecution }> {
  const attemptedProviderLabel = configuredLlmProviderLabel();
  try {
    const provider = getLlmProvider();
    const systemPrompt = await loadPrompt(promptFileName);
    const schemaName = promptFileName.replace(/\.md$/i, "").replace(/[^a-zA-Z0-9_-]/g, "_");
    const rawJsonSchema = z.toJSONSchema(schema);
    const jsonSchema = { ...(rawJsonSchema as Record<string, unknown>) };
    if ("$schema" in jsonSchema) {
      delete jsonSchema.$schema;
    }

    const response = await provider.generate({
      systemPrompt,
      userPrompt,
      temperature,
      maxOutputTokens,
      responseFormat: {
        type: "json_schema",
        schemaName,
        schema: jsonSchema,
        strict: true,
      },
    });

    const candidate = extractJsonCandidate(response.text);
    if (!candidate) {
      return {
        data: null,
        requestExecution: deterministicExecution({
          attemptedAi: true,
          attemptedProviderLabel,
          fallbackUsed: true,
          fallbackReason: "The AI response did not include usable JSON.",
        }),
      };
    }

    const parsed = JSON.parse(candidate) as unknown;
    const result = schema.safeParse(parsed);
    if (!result.success) {
      return {
        data: null,
        requestExecution: deterministicExecution({
          attemptedAi: true,
          attemptedProviderLabel,
          fallbackUsed: true,
          fallbackReason: "The AI response did not match the expected format.",
        }),
      };
    }
    return {
      data: result.data,
      requestExecution: aiExecution(normalizeProviderLabel(response.provider)),
    };
  } catch (error) {
    return {
      data: null,
      requestExecution: deterministicExecution({
        attemptedAi: true,
        attemptedProviderLabel,
        fallbackUsed: true,
        fallbackReason: error instanceof Error ? error.message : "Unknown AI provider error.",
      }),
    };
  }
}
