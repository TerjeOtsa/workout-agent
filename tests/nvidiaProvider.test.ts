import { describe, expect, it, vi } from "vitest";
import { NvidiaProvider } from "@/lib/llm/providers/nvidia";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
    },
  });
}

describe("NvidiaProvider", () => {
  it("sends nvidia-compatible payload and returns content", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        choices: [{ message: { content: "{\"ok\":true}" } }],
        usage: { total_tokens: 77 },
      }),
    );

    const provider = new NvidiaProvider("test-key", "qwen/qwen3.5-397b-a17b", {
      fetchFn: fetchMock,
      timeoutMs: 1000,
      topP: 0.8,
      topK: 20,
      repetitionPenalty: 1,
      enableThinking: false,
      stream: false,
    });

    const result = await provider.generate({
      systemPrompt: "system",
      userPrompt: "user",
      responseFormat: {
        type: "json_schema",
        schemaName: "Plan Schema",
        strict: true,
        schema: {
          type: "object",
          properties: {
            ok: { type: "boolean" },
          },
          required: ["ok"],
          additionalProperties: false,
        },
      },
      maxOutputTokens: 512,
    });

    expect(result.provider).toBe("nvidia");
    expect(result.text).toBe("{\"ok\":true}");

    const [url, init] = fetchMock.mock.calls[0] as [RequestInfo | URL, RequestInit];
    const payload = JSON.parse(String(init.body)) as {
      model?: string;
      stream?: boolean;
      top_p?: number;
      top_k?: number;
      repetition_penalty?: number;
      response_format?: { type?: string };
      nvext?: { guided_json?: Record<string, unknown> };
      chat_template_kwargs?: { enable_thinking?: boolean };
      max_tokens?: number;
    };

    expect(String(url)).toBe("https://integrate.api.nvidia.com/v1/chat/completions");
    expect(payload.model).toBe("qwen/qwen3.5-397b-a17b");
    expect(payload.stream).toBe(false);
    expect(payload.top_p).toBe(0.8);
    expect(payload.top_k).toBe(20);
    expect(payload.repetition_penalty).toBe(1);
    expect(payload.response_format?.type).toBe("json_object");
    expect(payload.nvext?.guided_json).toBeTruthy();
    expect(payload.chat_template_kwargs?.enable_thinking).toBe(false);
    expect(payload.max_tokens).toBe(512);
  });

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

    const provider = new NvidiaProvider("test-key", "qwen/qwen3.5-397b-a17b", {
      fetchFn: fetchMock,
      sleepFn: sleepMock,
      maxRetries: 2,
      initialRetryDelayMs: 1,
      maxRetryDelayMs: 2,
      timeoutMs: 1000,
      randomFn: () => 0,
      stream: false,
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

  it("reports a clear timeout message", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      const signal = init?.signal as AbortSignal;
      await new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(new DOMException("This operation was aborted", "AbortError")));
      });
      return jsonResponse({});
    });

    const provider = new NvidiaProvider("test-key", "qwen/qwen3.5-397b-a17b", {
      fetchFn: fetchMock,
      timeoutMs: 10,
      maxRetries: 0,
      stream: false,
    });

    await expect(
      provider.generate({
        systemPrompt: "system",
        userPrompt: "user",
      }),
    ).rejects.toThrow("timed out after 10 ms");
  });

  it("adds /no_think for nemotron models when reasoning is disabled", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        choices: [{ message: { content: "ok" } }],
        usage: { total_tokens: 10 },
      }),
    );

    const provider = new NvidiaProvider("test-key", "nvidia/llama-3.3-nemotron-super-49b-v1.5", {
      fetchFn: fetchMock,
      timeoutMs: 1000,
      stream: false,
      enableThinking: false,
    });

    await provider.generate({
      systemPrompt: "system prompt",
      userPrompt: "user",
      responseFormat: { type: "text" },
    });

    const [, init] = fetchMock.mock.calls[0] as [RequestInfo | URL, RequestInit];
    const payload = JSON.parse(String(init.body)) as {
      messages?: Array<{ role?: string; content?: string }>;
    };

    expect(payload.messages?.[0]?.role).toBe("system");
    expect(payload.messages?.[0]?.content).toBe("/no_think\nsystem prompt");
  });
});
