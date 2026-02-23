import { readFile } from "node:fs/promises";
import path from "node:path";
import { MockLlmProvider } from "@/lib/llm/providers/mock";
import { OpenAiProvider } from "@/lib/llm/providers/openai";
import type { LlmProvider } from "@/lib/llm/types";

let cachedProvider: LlmProvider | null = null;
const promptCache = new Map<string, string>();

function parsePositiveInt(raw: string | undefined, fallback: number) {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return Math.floor(parsed);
}

function parseNonNegativeInt(raw: string | undefined, fallback: number) {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return fallback;
  }
  return Math.floor(parsed);
}

function parseOptionalPositiveInt(raw: string | undefined) {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return undefined;
  }
  return Math.floor(parsed);
}

export function resetLlmProviderCache() {
  cachedProvider = null;
}

export function getLlmProvider() {
  if (cachedProvider) {
    return cachedProvider;
  }

  const configuredProvider = (process.env.LLM_PROVIDER ?? "mock").toLowerCase();
  const allowExternalLlm = process.env.ALLOW_EXTERNAL_LLM === "true";
  if (allowExternalLlm && configuredProvider === "openai" && process.env.OPENAI_API_KEY) {
    cachedProvider = new OpenAiProvider(
      process.env.OPENAI_API_KEY,
      process.env.OPENAI_MODEL ?? "gpt-4o-mini",
      {
        maxRetries: parseNonNegativeInt(process.env.OPENAI_MAX_RETRIES, 3),
        initialRetryDelayMs: parsePositiveInt(process.env.OPENAI_INITIAL_RETRY_DELAY_MS, 400),
        maxRetryDelayMs: parsePositiveInt(process.env.OPENAI_MAX_RETRY_DELAY_MS, 4000),
        timeoutMs: parsePositiveInt(process.env.OPENAI_TIMEOUT_MS, 25000),
        circuitFailureThreshold: parsePositiveInt(process.env.OPENAI_CIRCUIT_FAILURE_THRESHOLD, 5),
        circuitCooldownMs: parsePositiveInt(process.env.OPENAI_CIRCUIT_COOLDOWN_MS, 60000),
        latencyThresholdMs: parsePositiveInt(process.env.OPENAI_LATENCY_THRESHOLD_MS, 16000),
        slowResponseThreshold: parsePositiveInt(process.env.OPENAI_SLOW_RESPONSE_THRESHOLD, 3),
        maxDailyTokens: parseOptionalPositiveInt(process.env.OPENAI_MAX_DAILY_TOKENS),
        maxRequestsPerMinute: parseOptionalPositiveInt(process.env.OPENAI_MAX_REQUESTS_PER_MINUTE),
      },
    );
    return cachedProvider;
  }

  cachedProvider = new MockLlmProvider();
  return cachedProvider;
}

export async function loadPrompt(promptFileName: string) {
  const cached = promptCache.get(promptFileName);
  if (cached) {
    return cached;
  }

  const promptPath = path.join(process.cwd(), "prompts", "v1", promptFileName);
  const prompt = await readFile(promptPath, "utf8");
  promptCache.set(promptFileName, prompt);
  return prompt;
}
