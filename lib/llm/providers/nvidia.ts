import type { LlmGenerateInput, LlmGenerateOutput, LlmProvider } from "@/lib/llm/types";

type NvidiaChatError = {
  message?: string;
  type?: string;
  code?: string;
};

type NvidiaChatResponse = {
  choices?: Array<{
    message?: {
      content?: unknown;
    };
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  error?: NvidiaChatError;
};

type NvidiaResponseFormat =
  | {
      type: "json_object";
    }
  | {
      type: "json_schema";
      json_schema: {
        name: string;
        strict: boolean;
        schema: Record<string, unknown>;
      };
    };

export type NvidiaProviderOptions = {
  fetchFn?: typeof fetch;
  sleepFn?: (ms: number) => Promise<void>;
  nowFn?: () => number;
  randomFn?: () => number;
  maxRetries?: number;
  initialRetryDelayMs?: number;
  maxRetryDelayMs?: number;
  timeoutMs?: number;
  circuitFailureThreshold?: number;
  circuitCooldownMs?: number;
  latencyThresholdMs?: number;
  slowResponseThreshold?: number;
  maxDailyTokens?: number;
  maxRequestsPerMinute?: number;
  endpoint?: string;
  topP?: number;
  topK?: number;
  presencePenalty?: number;
  repetitionPenalty?: number;
  enableThinking?: boolean;
  useGuidedJson?: boolean;
  stream?: boolean;
};

const TRANSIENT_STATUSES = new Set([408, 409, 425, 429, 500, 502, 503, 504]);

const DEFAULTS = {
  maxRetries: 3,
  initialRetryDelayMs: 400,
  maxRetryDelayMs: 4000,
  timeoutMs: 25_000,
  circuitFailureThreshold: 5,
  circuitCooldownMs: 60_000,
  latencyThresholdMs: 16_000,
  slowResponseThreshold: 3,
  endpoint: "https://integrate.api.nvidia.com/v1/chat/completions",
  topP: 0.8,
  topK: 20,
  presencePenalty: 0,
  repetitionPenalty: 1,
  enableThinking: false,
  useGuidedJson: true,
  stream: true,
};

type CircuitState = {
  openUntilMs: number;
  openReason: string;
  consecutiveFailures: number;
  consecutiveSlowResponses: number;
  minuteWindowStartMs: number;
  minuteRequestCount: number;
  tokenDayKey: string;
  dailyTokenCount: number;
};

function asPositiveInt(value: number | undefined, fallback: number) {
  if (!Number.isFinite(value) || (value as number) <= 0) {
    return fallback;
  }
  return Math.floor(value as number);
}

function clampNonNegative(value: number | undefined, fallback: number) {
  if (!Number.isFinite(value) || (value as number) < 0) {
    return fallback;
  }
  return Math.floor(value as number);
}

function sanitizeSchemaName(value: string) {
  const trimmed = value.trim();
  const normalized = trimmed.replace(/[^a-zA-Z0-9_-]/g, "_").replace(/_+/g, "_").slice(0, 64);
  if (!normalized) {
    return "structured_output";
  }
  if (/^[0-9]/.test(normalized)) {
    return `schema_${normalized}`.slice(0, 64);
  }
  return normalized;
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

function dayKeyUtc(nowMs: number) {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function nextUtcDayStart(nowMs: number) {
  const next = new Date(nowMs);
  next.setUTCHours(24, 0, 0, 0);
  return next.getTime();
}

function extractErrorMessage(status: number, body: NvidiaChatResponse | null) {
  const apiMessage = body?.error?.message?.trim();
  if (apiMessage) {
    return `NVIDIA request failed with status ${status}: ${apiMessage}`;
  }
  return `NVIDIA request failed with status ${status}`;
}

function isAbortError(error: unknown) {
  if (!(error instanceof Error)) {
    return false;
  }
  if (error.name === "AbortError") {
    return true;
  }
  const message = error.message.toLowerCase();
  return message.includes("aborted") || message.includes("timeout");
}

function isLikelyTransientNetworkError(error: unknown) {
  if (!(error instanceof Error)) {
    return false;
  }
  const message = error.message.toLowerCase();
  return (
    message.includes("fetch failed") ||
    message.includes("network") ||
    message.includes("econnreset") ||
    message.includes("econnrefused") ||
    message.includes("etimedout") ||
    message.includes("socket")
  );
}

function modelUsesPromptReasoningControl(model: string) {
  return model.toLowerCase().includes("nemotron");
}

function applyReasoningDirective(systemPrompt: string, model: string, enableThinking: boolean) {
  if (!modelUsesPromptReasoningControl(model)) {
    return systemPrompt;
  }

  const trimmed = systemPrompt.trimStart();
  if (trimmed.startsWith("/no_think") || trimmed.startsWith("/think")) {
    return systemPrompt;
  }

  return enableThinking ? `/think\n${systemPrompt}` : `/no_think\n${systemPrompt}`;
}

export class NvidiaProvider implements LlmProvider {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly fetchFn: typeof fetch;
  private readonly sleepFn: (ms: number) => Promise<void>;
  private readonly nowFn: () => number;
  private readonly randomFn: () => number;
  private readonly maxRetries: number;
  private readonly initialRetryDelayMs: number;
  private readonly maxRetryDelayMs: number;
  private readonly timeoutMs: number;
  private readonly circuitFailureThreshold: number;
  private readonly circuitCooldownMs: number;
  private readonly latencyThresholdMs: number;
  private readonly slowResponseThreshold: number;
  private readonly maxDailyTokens: number | null;
  private readonly maxRequestsPerMinute: number | null;
  private readonly endpoint: string;
  private readonly topP: number;
  private readonly topK: number;
  private readonly presencePenalty: number;
  private readonly repetitionPenalty: number;
  private readonly enableThinking: boolean;
  private readonly useGuidedJson: boolean;
  private readonly stream: boolean;

  private readonly state: CircuitState = {
    openUntilMs: 0,
    openReason: "",
    consecutiveFailures: 0,
    consecutiveSlowResponses: 0,
    minuteWindowStartMs: 0,
    minuteRequestCount: 0,
    tokenDayKey: "",
    dailyTokenCount: 0,
  };

  constructor(apiKey: string, model: string, options: NvidiaProviderOptions = {}) {
    this.apiKey = apiKey;
    this.model = model;
    this.fetchFn = options.fetchFn ?? fetch;
    this.sleepFn = options.sleepFn ?? sleep;
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.randomFn = options.randomFn ?? (() => Math.random());
    this.maxRetries = clampNonNegative(options.maxRetries, DEFAULTS.maxRetries);
    this.initialRetryDelayMs = asPositiveInt(options.initialRetryDelayMs, DEFAULTS.initialRetryDelayMs);
    this.maxRetryDelayMs = asPositiveInt(options.maxRetryDelayMs, DEFAULTS.maxRetryDelayMs);
    this.timeoutMs = asPositiveInt(options.timeoutMs, DEFAULTS.timeoutMs);
    this.circuitFailureThreshold = asPositiveInt(
      options.circuitFailureThreshold,
      DEFAULTS.circuitFailureThreshold,
    );
    this.circuitCooldownMs = asPositiveInt(options.circuitCooldownMs, DEFAULTS.circuitCooldownMs);
    this.latencyThresholdMs = asPositiveInt(options.latencyThresholdMs, DEFAULTS.latencyThresholdMs);
    this.slowResponseThreshold = asPositiveInt(options.slowResponseThreshold, DEFAULTS.slowResponseThreshold);
    this.maxDailyTokens =
      options.maxDailyTokens && options.maxDailyTokens > 0 ? Math.floor(options.maxDailyTokens) : null;
    this.maxRequestsPerMinute =
      options.maxRequestsPerMinute && options.maxRequestsPerMinute > 0
        ? Math.floor(options.maxRequestsPerMinute)
        : null;
    this.endpoint = options.endpoint ?? DEFAULTS.endpoint;
    this.topP = Number.isFinite(options.topP) ? Number(options.topP) : DEFAULTS.topP;
    this.topK = Number.isFinite(options.topK) ? Math.max(1, Math.floor(Number(options.topK))) : DEFAULTS.topK;
    this.presencePenalty = Number.isFinite(options.presencePenalty)
      ? Number(options.presencePenalty)
      : DEFAULTS.presencePenalty;
    this.repetitionPenalty = Number.isFinite(options.repetitionPenalty)
      ? Number(options.repetitionPenalty)
      : DEFAULTS.repetitionPenalty;
    this.enableThinking =
      typeof options.enableThinking === "boolean" ? options.enableThinking : DEFAULTS.enableThinking;
    this.useGuidedJson = typeof options.useGuidedJson === "boolean" ? options.useGuidedJson : DEFAULTS.useGuidedJson;
    this.stream = typeof options.stream === "boolean" ? options.stream : DEFAULTS.stream;
  }

  private buildResponseFormat(
    format: LlmGenerateInput["responseFormat"] | undefined,
  ): NvidiaResponseFormat | undefined {
    if (!format || format.type === "text") {
      return undefined;
    }

    if (format.type === "json_object") {
      return { type: "json_object" };
    }

    if (this.useGuidedJson) {
      return { type: "json_object" };
    }

    return {
      type: "json_schema",
      json_schema: {
        name: sanitizeSchemaName(format.schemaName),
        strict: format.strict ?? true,
        schema: format.schema,
      },
    };
  }

  private extractText(content: unknown) {
    if (typeof content === "string") {
      return content.trim();
    }

    if (!Array.isArray(content)) {
      return "";
    }

    const segments: string[] = [];
    for (const part of content) {
      if (typeof part === "string") {
        segments.push(part);
        continue;
      }
      if (!part || typeof part !== "object") {
        continue;
      }

      const maybeText =
        "text" in part && typeof (part as { text?: unknown }).text === "string"
          ? (part as { text: string }).text
          : null;
      if (maybeText) {
        segments.push(maybeText);
      }
    }

    return segments.join("\n").trim();
  }

  private extractChunkText(content: unknown) {
    if (typeof content === "string") {
      return content;
    }

    if (!Array.isArray(content)) {
      return "";
    }

    const segments: string[] = [];
    for (const part of content) {
      if (typeof part === "string") {
        segments.push(part);
        continue;
      }
      if (!part || typeof part !== "object") {
        continue;
      }

      const maybeText =
        "text" in part && typeof (part as { text?: unknown }).text === "string"
          ? (part as { text: string }).text
          : null;
      if (maybeText) {
        segments.push(maybeText);
      }
    }

    return segments.join("");
  }

  private ensureTokenBudgetDay(nowMs: number) {
    const key = dayKeyUtc(nowMs);
    if (this.state.tokenDayKey === key) {
      return;
    }
    this.state.tokenDayKey = key;
    this.state.dailyTokenCount = 0;
  }

  private ensureCircuitClosed(nowMs: number) {
    if (this.state.openUntilMs <= nowMs) {
      if (this.state.openUntilMs > 0) {
        this.state.openUntilMs = 0;
        this.state.openReason = "";
        this.state.consecutiveFailures = 0;
        this.state.consecutiveSlowResponses = 0;
      }
      return;
    }

    const until = new Date(this.state.openUntilMs).toISOString();
    const reason = this.state.openReason ? ` Reason: ${this.state.openReason}` : "";
    throw new Error(`NVIDIA circuit is open until ${until}.${reason}`);
  }

  private consumeRequestBudget(nowMs: number) {
    if (!this.maxRequestsPerMinute) {
      return;
    }

    if (this.state.minuteWindowStartMs === 0 || nowMs - this.state.minuteWindowStartMs >= 60_000) {
      this.state.minuteWindowStartMs = nowMs;
      this.state.minuteRequestCount = 0;
    }

    if (this.state.minuteRequestCount >= this.maxRequestsPerMinute) {
      this.state.openUntilMs = this.state.minuteWindowStartMs + 60_000;
      this.state.openReason =
        `Request-per-minute budget exceeded (${this.maxRequestsPerMinute}/min). Retry when the minute window resets.`;
      this.ensureCircuitClosed(nowMs);
      return;
    }

    this.state.minuteRequestCount += 1;
  }

  private updateTokenBudget(totalTokens: number | undefined, nowMs: number) {
    if (!this.maxDailyTokens || !Number.isFinite(totalTokens) || (totalTokens as number) <= 0) {
      return;
    }

    this.ensureTokenBudgetDay(nowMs);
    this.state.dailyTokenCount += Math.floor(totalTokens as number);
    if (this.state.dailyTokenCount > this.maxDailyTokens) {
      this.state.openUntilMs = nextUtcDayStart(nowMs);
      this.state.openReason =
        `Daily token budget exceeded (${this.state.dailyTokenCount}/${this.maxDailyTokens}). Circuit remains open until next UTC day.`;
    }
  }

  private recordSuccess(latencyMs: number, nowMs: number) {
    this.state.consecutiveFailures = 0;

    if (latencyMs > this.latencyThresholdMs) {
      this.state.consecutiveSlowResponses += 1;
    } else {
      this.state.consecutiveSlowResponses = 0;
    }

    if (this.state.consecutiveSlowResponses >= this.slowResponseThreshold) {
      this.state.openUntilMs = nowMs + this.circuitCooldownMs;
      this.state.openReason =
        `Latency breaker opened after ${this.state.consecutiveSlowResponses} slow responses (>${this.latencyThresholdMs} ms).`;
      this.state.consecutiveSlowResponses = 0;
    }
  }

  private recordFailure(nowMs: number, reason: string) {
    this.state.consecutiveFailures += 1;
    if (this.state.consecutiveFailures >= this.circuitFailureThreshold) {
      this.state.openUntilMs = nowMs + this.circuitCooldownMs;
      this.state.openReason =
        `Failure threshold reached (${this.state.consecutiveFailures}/${this.circuitFailureThreshold}). Last error: ${reason}`;
    }
  }

  private shouldRetry(status: number, attempt: number) {
    return attempt < this.maxRetries && TRANSIENT_STATUSES.has(status);
  }

  private async waitBeforeRetry(attempt: number) {
    const exponential = Math.min(this.maxRetryDelayMs, this.initialRetryDelayMs * 2 ** attempt);
    const jitter = 0.75 + this.randomFn() * 0.5;
    const delayMs = Math.max(1, Math.round(exponential * jitter));
    await this.sleepFn(delayMs);
  }

  private async parseStreamResponse(response: Response) {
    if (!response.body) {
      throw new Error("NVIDIA stream response missing body.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let aggregatedText = "";
    let usage: NvidiaChatResponse["usage"] | undefined;
    let receivedDone = false;

    while (!receivedDone) {
      const { value, done } = await reader.read();
      if (done) {
        break;
      }

      buffer += decoder.decode(value, { stream: true });
      let lineBreakIndex = buffer.indexOf("\n");
      while (lineBreakIndex >= 0) {
        const rawLine = buffer.slice(0, lineBreakIndex).trim();
        buffer = buffer.slice(lineBreakIndex + 1);
        lineBreakIndex = buffer.indexOf("\n");

        if (!rawLine.startsWith("data:")) {
          continue;
        }

        const payload = rawLine.slice(5).trim();
        if (!payload) {
          continue;
        }
        if (payload === "[DONE]") {
          receivedDone = true;
          break;
        }

        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{
              delta?: {
                content?: unknown;
              };
              message?: {
                content?: unknown;
              };
            }>;
            usage?: NvidiaChatResponse["usage"];
          };
          const choice = parsed.choices?.[0];
          const deltaText = this.extractChunkText(choice?.delta?.content ?? choice?.message?.content);
          if (deltaText) {
            aggregatedText += deltaText;
          }
          if (parsed.usage) {
            usage = parsed.usage;
          }
        } catch {
          // Ignore malformed SSE payloads and continue collecting.
        }
      }
    }

    const trailing = buffer.trim();
    if (!receivedDone && trailing.startsWith("data:")) {
      const payload = trailing.slice(5).trim();
      if (payload === "[DONE]") {
        receivedDone = true;
      } else if (payload) {
        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{
              delta?: {
                content?: unknown;
              };
              message?: {
                content?: unknown;
              };
            }>;
            usage?: NvidiaChatResponse["usage"];
          };
          const choice = parsed.choices?.[0];
          const deltaText = this.extractChunkText(choice?.delta?.content ?? choice?.message?.content);
          if (deltaText) {
            aggregatedText += deltaText;
          }
          if (parsed.usage) {
            usage = parsed.usage;
          }
        } catch {
          // Ignore malformed trailing payload.
        }
      }
    }

    await reader.cancel().catch(() => {});

    return {
      text: aggregatedText.trim(),
      usage,
    };
  }

  private async callNvidia(payload: Record<string, unknown>, useStream: boolean) {
    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);

    try {
      const response = await this.fetchFn(this.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: useStream ? "text/event-stream" : "application/json",
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      if (useStream) {
        if (!response.ok) {
          let data: NvidiaChatResponse | null = null;
          try {
            data = (await response.json()) as NvidiaChatResponse;
          } catch {
            data = null;
          }
          return { response, data, streamed: null };
        }

        const streamed = await this.parseStreamResponse(response);
        return { response, data: null, streamed };
      }

      let data: NvidiaChatResponse | null = null;
      try {
        data = (await response.json()) as NvidiaChatResponse;
      } catch {
        data = null;
      }

      return { response, data, streamed: null };
    } catch (error) {
      if (isAbortError(error)) {
        throw new Error(`NVIDIA request timed out after ${this.timeoutMs} ms.`);
      }
      throw error;
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  async generate(input: LlmGenerateInput): Promise<LlmGenerateOutput> {
    let lastErrorMessage = "NVIDIA request failed.";
    const responseFormat = this.buildResponseFormat(input.responseFormat);
    const useStream = this.stream && (input.responseFormat?.type ?? "text") === "text";
    const systemPrompt = applyReasoningDirective(input.systemPrompt, this.model, this.enableThinking);

    const payload: Record<string, unknown> = {
      model: this.model,
      temperature: input.temperature ?? 0.2,
      top_p: this.topP,
      top_k: this.topK,
      presence_penalty: this.presencePenalty,
      repetition_penalty: this.repetitionPenalty,
      stream: useStream,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: input.userPrompt },
      ],
      chat_template_kwargs: {
        enable_thinking: this.enableThinking,
      },
    };

    if (responseFormat) {
      payload.response_format = responseFormat;
    }
    if (input.responseFormat?.type === "json_schema" && this.useGuidedJson) {
      payload.nvext = {
        guided_json: input.responseFormat.schema,
      };
    }
    if (Number.isFinite(input.maxOutputTokens) && (input.maxOutputTokens as number) > 0) {
      payload.max_tokens = Math.floor(input.maxOutputTokens as number);
    }

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      const startedAt = this.nowFn();
      this.ensureTokenBudgetDay(startedAt);
      this.ensureCircuitClosed(startedAt);
      this.consumeRequestBudget(startedAt);

      try {
        const { response, data, streamed } = await this.callNvidia(payload, useStream);

        if (!response.ok) {
          const message = extractErrorMessage(response.status, data);
          lastErrorMessage = message;
          if (this.shouldRetry(response.status, attempt)) {
            await this.waitBeforeRetry(attempt);
            continue;
          }
          this.recordFailure(this.nowFn(), message);
          throw new Error(message);
        }

        const text = streamed?.text || this.extractText(data?.choices?.[0]?.message?.content);
        if (!text) {
          const message = "NVIDIA response missing content.";
          lastErrorMessage = message;
          if (attempt < this.maxRetries) {
            await this.waitBeforeRetry(attempt);
            continue;
          }
          this.recordFailure(this.nowFn(), message);
          throw new Error(message);
        }

        const completedAt = this.nowFn();
        const latencyMs = Math.max(0, completedAt - startedAt);
        const usage = {
          promptTokens: streamed?.usage?.prompt_tokens ?? data?.usage?.prompt_tokens,
          completionTokens: streamed?.usage?.completion_tokens ?? data?.usage?.completion_tokens,
          totalTokens: streamed?.usage?.total_tokens ?? data?.usage?.total_tokens,
        };

        this.updateTokenBudget(usage.totalTokens, completedAt);
        this.recordSuccess(latencyMs, completedAt);

        return {
          provider: "nvidia",
          model: this.model,
          text,
          usage,
          latencyMs,
        };
      } catch (error) {
        const retryable = isAbortError(error) || isLikelyTransientNetworkError(error);
        const isFinalAttempt = attempt >= this.maxRetries;
        if (retryable && !isFinalAttempt) {
          lastErrorMessage = error instanceof Error ? error.message : lastErrorMessage;
          await this.waitBeforeRetry(attempt);
          continue;
        }

        const finalMessage = error instanceof Error ? error.message : lastErrorMessage;
        if (retryable && isFinalAttempt) {
          this.recordFailure(this.nowFn(), finalMessage);
        }
        throw new Error(finalMessage);
      }
    }

    const nowMs = this.nowFn();
    this.recordFailure(nowMs, lastErrorMessage);
    throw new Error(lastErrorMessage);
  }
}
