import { handleAgentRoute } from "@/lib/api/agentService";

export async function GET(request: Request) {
  return handleAgentRoute({
    request,
    routeKey: "agent-status",
    requireTrustedOrigin: false,
    handler: async () => ({
      service: "Overload Coach Agent API",
      version: "v1",
      endpoints: [
        "POST /api/v1/agents/plan-week",
        "POST /api/v1/agents/session-tune",
        "POST /api/v1/agents/meal-log",
        "POST /api/v1/agents/recipe",
        "POST /api/v1/agents/pain-check",
        "GET /api/v1/agents/overload",
        "GET /api/v1/agents/analytics",
      ],
    }),
  });
}
