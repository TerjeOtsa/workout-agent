export function isAgentOrchestrationEnabled() {
  return process.env.AGENT_ORCHESTRATION_ENABLED !== "false";
}

export function isNvidiaProviderConfigured() {
  return (
    process.env.ALLOW_EXTERNAL_LLM === "true" &&
    (process.env.LLM_PROVIDER ?? "mock").toLowerCase() === "nvidia" &&
    Boolean(process.env.NVIDIA_API_KEY)
  );
}

export function isOpenAiProviderConfigured() {
  return (
    process.env.ALLOW_EXTERNAL_LLM === "true" &&
    (process.env.LLM_PROVIDER ?? "mock").toLowerCase() === "openai" &&
    Boolean(process.env.OPENAI_API_KEY)
  );
}

export function isExternalLlmProviderConfigured() {
  return isOpenAiProviderConfigured() || isNvidiaProviderConfigured();
}

export function shouldUseLlmRefinement() {
  return (
    isAgentOrchestrationEnabled() &&
    process.env.LLM_ENABLE_REFINEMENT === "true" &&
    isExternalLlmProviderConfigured()
  );
}
