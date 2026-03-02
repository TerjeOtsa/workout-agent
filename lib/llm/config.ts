import { readFile } from "node:fs/promises";
import path from "node:path";
import { MockLlmProvider } from "@/lib/llm/providers/mock";
import { NvidiaProvider } from "@/lib/llm/providers/nvidia";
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

function parseFiniteNumber(raw: string | undefined, fallback: number) {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return parsed;
}

function parseBoolean(raw: string | undefined, fallback: boolean) {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === "true") {
    return true;
  }
  if (normalized === "false") {
    return false;
  }
  return fallback;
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

  if (allowExternalLlm && configuredProvider === "nvidia" && process.env.NVIDIA_API_KEY) {
    cachedProvider = new NvidiaProvider(
      process.env.NVIDIA_API_KEY,
      process.env.NVIDIA_MODEL ?? "qwen/qwen3.5-397b-a17b",
      {
        maxRetries: parseNonNegativeInt(process.env.NVIDIA_MAX_RETRIES, 3),
        initialRetryDelayMs: parsePositiveInt(process.env.NVIDIA_INITIAL_RETRY_DELAY_MS, 400),
        maxRetryDelayMs: parsePositiveInt(process.env.NVIDIA_MAX_RETRY_DELAY_MS, 4000),
        timeoutMs: parsePositiveInt(process.env.NVIDIA_TIMEOUT_MS, 25000),
        circuitFailureThreshold: parsePositiveInt(process.env.NVIDIA_CIRCUIT_FAILURE_THRESHOLD, 5),
        circuitCooldownMs: parsePositiveInt(process.env.NVIDIA_CIRCUIT_COOLDOWN_MS, 60000),
        latencyThresholdMs: parsePositiveInt(process.env.NVIDIA_LATENCY_THRESHOLD_MS, 16000),
        slowResponseThreshold: parsePositiveInt(process.env.NVIDIA_SLOW_RESPONSE_THRESHOLD, 3),
        maxDailyTokens: parseOptionalPositiveInt(process.env.NVIDIA_MAX_DAILY_TOKENS),
        maxRequestsPerMinute: parseOptionalPositiveInt(process.env.NVIDIA_MAX_REQUESTS_PER_MINUTE),
        endpoint: process.env.NVIDIA_BASE_URL ?? "https://integrate.api.nvidia.com/v1/chat/completions",
        topP: parseFiniteNumber(process.env.NVIDIA_TOP_P, 0.8),
        topK: parseFiniteNumber(process.env.NVIDIA_TOP_K, 20),
        presencePenalty: parseFiniteNumber(process.env.NVIDIA_PRESENCE_PENALTY, 0),
        repetitionPenalty: parseFiniteNumber(process.env.NVIDIA_REPETITION_PENALTY, 1),
        enableThinking: parseBoolean(process.env.NVIDIA_ENABLE_THINKING, false),
        useGuidedJson: parseBoolean(process.env.NVIDIA_USE_GUIDED_JSON, true),
        stream: parseBoolean(process.env.NVIDIA_STREAM, true),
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
