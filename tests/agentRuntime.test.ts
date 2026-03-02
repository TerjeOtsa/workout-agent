import { afterEach, describe, expect, it } from "vitest";
import {
  isAgentOrchestrationEnabled,
  isExternalLlmProviderConfigured,
  isNvidiaProviderConfigured,
  isOpenAiProviderConfigured,
  shouldUseLlmRefinement,
} from "@/lib/agents/runtime";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("agent runtime configuration", () => {
  it("disables orchestration when explicit false", () => {
    process.env.AGENT_ORCHESTRATION_ENABLED = "false";
    expect(isAgentOrchestrationEnabled()).toBe(false);
  });

  it("requires explicit external opt-in + openai provider + key for llm refinement", () => {
    process.env.AGENT_ORCHESTRATION_ENABLED = "true";
    process.env.LLM_ENABLE_REFINEMENT = "true";
    process.env.LLM_PROVIDER = "openai";
    process.env.ALLOW_EXTERNAL_LLM = "false";
    process.env.OPENAI_API_KEY = "";
    expect(isOpenAiProviderConfigured()).toBe(false);
    expect(shouldUseLlmRefinement()).toBe(false);

    process.env.OPENAI_API_KEY = "test-key";
    expect(isOpenAiProviderConfigured()).toBe(false);
    expect(shouldUseLlmRefinement()).toBe(false);

    process.env.ALLOW_EXTERNAL_LLM = "true";
    expect(isOpenAiProviderConfigured()).toBe(true);
    expect(isExternalLlmProviderConfigured()).toBe(true);
    expect(shouldUseLlmRefinement()).toBe(true);
  });

  it("supports nvidia as an external provider for llm refinement", () => {
    process.env.AGENT_ORCHESTRATION_ENABLED = "true";
    process.env.LLM_ENABLE_REFINEMENT = "true";
    process.env.LLM_PROVIDER = "nvidia";
    process.env.ALLOW_EXTERNAL_LLM = "false";
    process.env.NVIDIA_API_KEY = "";

    expect(isNvidiaProviderConfigured()).toBe(false);
    expect(isExternalLlmProviderConfigured()).toBe(false);
    expect(shouldUseLlmRefinement()).toBe(false);

    process.env.NVIDIA_API_KEY = "test-key";
    expect(isNvidiaProviderConfigured()).toBe(false);
    expect(isExternalLlmProviderConfigured()).toBe(false);

    process.env.ALLOW_EXTERNAL_LLM = "true";
    expect(isNvidiaProviderConfigured()).toBe(true);
    expect(isExternalLlmProviderConfigured()).toBe(true);
    expect(shouldUseLlmRefinement()).toBe(true);
  });
});
