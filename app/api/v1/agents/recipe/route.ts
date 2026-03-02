import { z } from "zod";
import { handleAgentRoute, parseJsonBody } from "@/lib/api/agentService";
import { agentOrchestrator } from "@/lib/agents/orchestrator";

const recipeSchema = z.object({
  prompt: z.string().trim().min(1, "Recipe prompt is required."),
});

export async function POST(request: Request) {
  return handleAgentRoute<z.infer<typeof recipeSchema>>({
    request,
    routeKey: "recipe",
    parseInput: parseJsonBody(recipeSchema),
    handler: async ({ user, input }) => {
      const result = await agentOrchestrator.runMealIdeas(user.id, input.prompt);
      return {
        mealIdeas: result.mealIdeas ?? null,
        recipe: result.mealIdeas?.suggestions[0] ?? null,
      };
    },
  });
}
