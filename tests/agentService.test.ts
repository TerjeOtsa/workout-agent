import { afterEach, describe, expect, it } from "vitest";
import { consumeAgentApiRateLimit } from "@/lib/agentApiRateLimit";
import { getAgentExecutionDescriptor } from "@/lib/api/agentService";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("agent service helpers", () => {
  it("reports deterministic local mode when refinement is disabled", () => {
    process.env = {
      ...ORIGINAL_ENV,
      AGENT_ORCHESTRATION_ENABLED: "true",
      LLM_ENABLE_REFINEMENT: "false",
      LLM_PROVIDER: "nvidia",
      ALLOW_EXTERNAL_LLM: "true",
      NVIDIA_API_KEY: "key",
    };

    expect(getAgentExecutionDescriptor()).toEqual({
      mode: "deterministic",
      provider: "Local",
      orchestrationEnabled: true,
      llmRefinementEnabled: false,
      fallbackLikely: true,
    });
  });

  it("reports hybrid ai mode when external refinement is available", () => {
    process.env = {
      ...ORIGINAL_ENV,
      AGENT_ORCHESTRATION_ENABLED: "true",
      LLM_ENABLE_REFINEMENT: "true",
      LLM_PROVIDER: "nvidia",
      ALLOW_EXTERNAL_LLM: "true",
      NVIDIA_API_KEY: "key",
    };

    expect(getAgentExecutionDescriptor()).toEqual({
      mode: "hybrid_ai",
      provider: "NVIDIA",
      orchestrationEnabled: true,
      llmRefinementEnabled: true,
      fallbackLikely: false,
    });
  });

  it("enforces agent api rate limits", () => {
    const key = `test-${Date.now()}`;
    let lastResult = consumeAgentApiRateLimit(key);

    expect(lastResult.allowed).toBe(true);

    for (let index = 0; index < 150; index += 1) {
      lastResult = consumeAgentApiRateLimit(key);
    }

    expect(lastResult.allowed).toBe(false);
    expect(lastResult.retryAfterMs).toBeGreaterThan(0);
  });
});
