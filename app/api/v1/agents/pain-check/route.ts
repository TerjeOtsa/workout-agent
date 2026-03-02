import { z } from "zod";
import { handleAgentRoute, parseJsonBody } from "@/lib/api/agentService";
import { agentOrchestrator } from "@/lib/agents/orchestrator";

const painCheckSchema = z.object({
  symptomText: z.string().trim().min(1, "Symptom text is required."),
  severity: z.number().int().min(0).max(10),
  location: z.string().trim().min(1, "Location is required."),
  exerciseName: z.string().trim().optional(),
});

export async function POST(request: Request) {
  return handleAgentRoute<z.infer<typeof painCheckSchema>>({
    request,
    routeKey: "pain-check",
    parseInput: parseJsonBody(painCheckSchema),
    handler: async ({ user, input }) =>
      agentOrchestrator.runPainSafety(user.id, {
        symptomText: input.symptomText,
        severity: input.severity,
        location: input.location,
        exerciseName: input.exerciseName,
      }),
  });
}
