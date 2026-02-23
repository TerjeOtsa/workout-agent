export function isAgentOrchestrationEnabled() {
  return process.env.AGENT_ORCHESTRATION_ENABLED !== "false";
}

export function isOpenAiProviderConfigured() {
  return (
    process.env.ALLOW_EXTERNAL_LLM === "true" &&
    (process.env.LLM_PROVIDER ?? "mock").toLowerCase() === "openai" &&
    Boolean(process.env.OPENAI_API_KEY)
  );
}

export function shouldUseLlmRefinement() {
  return isAgentOrchestrationEnabled() && process.env.LLM_ENABLE_REFINEMENT === "true" && isOpenAiProviderConfigured();
}
