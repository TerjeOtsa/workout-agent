import { handleAgentRoute } from "@/lib/api/agentService";
import { agentOrchestrator } from "@/lib/agents/orchestrator";

export async function GET(request: Request) {
  return handleAgentRoute({
    request,
    routeKey: "overload",
    requireTrustedOrigin: false,
    handler: async ({ user }) => agentOrchestrator.runProgressiveOverload(user.id),
  });
}
