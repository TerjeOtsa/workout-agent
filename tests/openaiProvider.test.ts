import { describe, expect, it, vi } from "vitest";
import { OpenAiProvider } from "@/lib/llm/providers/openai";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

describe("OpenAiProvider resilience", () => {
  it("retries transient failures with backoff and succeeds", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ error: { message: "rate limited" } }, 429))
      .mockResolvedValueOnce(
        jsonResponse({
          choices: [{ message: { content: "{\"ok\":true}" } }],
          usage: { total_tokens: 42 },
        }),
      );

    const sleepMock = vi.fn(async () => {});

    const provider = new OpenAiProvider("test-key", "gpt-4o-mini", {
      fetchFn: fetchMock,
      sleepFn: sleepMock,
      maxRetries: 2,
      initialRetryDelayMs: 1,
      maxRetryDelayMs: 2,
      timeoutMs: 1000,
      randomFn: () => 0,
    });

    const result = await provider.generate({
      systemPrompt: "system",
      userPrompt: "user",
      responseFormat: { type: "json_object" },
    });

    expect(result.text).toBe("{\"ok\":true}");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(sleepMock).toHaveBeenCalledTimes(1);
  });

  it("sends strict json_schema response format when requested", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        choices: [{ message: { content: "{\"value\":1}" } }],
      }),
    );

    const provider = new OpenAiProvider("test-key", "gpt-4o-mini", {
      fetchFn: fetchMock,
      timeoutMs: 1000,
    });

    await provider.generate({
      systemPrompt: "system",
      userPrompt: "user",
      responseFormat: {
        type: "json_schema",
        schemaName: "My Schema Name",
        strict: true,
        schema: {
          type: "object",
          properties: {
            value: { type: "number" },
          },
          required: ["value"],
          additionalProperties: false,
        },
      },
    });

    const [, init] = fetchMock.mock.calls[0] as [RequestInfo | URL, RequestInit];
    const payload = JSON.parse(String(init.body)) as {
      response_format?: {
        type: string;
        json_schema?: {
          name?: string;
          strict?: boolean;
        };
      };
    };

    expect(payload.response_format?.type).toBe("json_schema");
    expect(payload.response_format?.json_schema?.strict).toBe(true);
    expect(payload.response_format?.json_schema?.name).toBe("My_Schema_Name");
  });

  it("opens a failure circuit after repeated hard failures", async () => {
    let nowMs = Date.parse("2026-02-22T12:00:00.000Z");

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ error: { message: "server error" } }, 500));

    const provider = new OpenAiProvider("test-key", "gpt-4o-mini", {
      fetchFn: fetchMock,
      nowFn: () => nowMs,
      maxRetries: 0,
      timeoutMs: 1000,
      circuitFailureThreshold: 2,
      circuitCooldownMs: 60_000,
    });

    await expect(
      provider.generate({
        systemPrompt: "system",
        userPrompt: "attempt 1",
      }),
    ).rejects.toThrow("status 500");

    await expect(
      provider.generate({
        systemPrompt: "system",
        userPrompt: "attempt 2",
      }),
    ).rejects.toThrow("status 500");

    await expect(
      provider.generate({
        systemPrompt: "system",
        userPrompt: "attempt 3",
      }),
    ).rejects.toThrow("circuit is open");

    expect(fetchMock).toHaveBeenCalledTimes(2);

    nowMs += 61_000;
    await expect(
      provider.generate({
        systemPrompt: "system",
        userPrompt: "attempt after cooldown",
      }),
    ).rejects.toThrow("status 500");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("opens circuit for the rest of day when daily token budget is exceeded", async () => {
    const nowMs = Date.parse("2026-02-22T10:00:00.000Z");

    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () =>
      jsonResponse({
        choices: [{ message: { content: "{\"ok\":true}" } }],
        usage: { total_tokens: 60 },
      }),
    );

    const provider = new OpenAiProvider("test-key", "gpt-4o-mini", {
      fetchFn: fetchMock,
      nowFn: () => nowMs,
      maxRetries: 0,
      timeoutMs: 1000,
      maxDailyTokens: 100,
    });

    await provider.generate({ systemPrompt: "system", userPrompt: "one" });
    await provider.generate({ systemPrompt: "system", userPrompt: "two" });

    await expect(
      provider.generate({
        systemPrompt: "system",
        userPrompt: "three",
      }),
    ).rejects.toThrow("circuit is open");

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("reports a clear timeout message", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      const signal = init?.signal as AbortSignal;
      await new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(new DOMException("This operation was aborted", "AbortError")));
      });
      return jsonResponse({});
    });

    const provider = new OpenAiProvider("test-key", "gpt-4o-mini", {
      fetchFn: fetchMock,
      timeoutMs: 10,
      maxRetries: 0,
    });

    await expect(
      provider.generate({
        systemPrompt: "system",
        userPrompt: "user",
      }),
    ).rejects.toThrow("timed out after 10 ms");
  });
});
