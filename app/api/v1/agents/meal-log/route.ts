import { z } from "zod";
import { handleAgentRoute, parseJsonBody } from "@/lib/api/agentService";
import { agentOrchestrator } from "@/lib/agents/orchestrator";

const mealLogSchema = z.object({
  rawText: z.string().trim().min(1, "Meal text is required."),
});

export async function POST(request: Request) {
  return handleAgentRoute<z.infer<typeof mealLogSchema>>({
    request,
    routeKey: "meal-log",
    parseInput: parseJsonBody(mealLogSchema),
    handler: async ({ user, input }) => {
      const result = await agentOrchestrator.runNutrition(user.id, input.rawText);
      return {
        caloriesTarget: result.caloriesTarget,
        mealLog: result.mealLog ?? null,
      };
    },
  });
}
