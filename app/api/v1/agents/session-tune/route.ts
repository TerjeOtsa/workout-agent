import { z } from "zod";
import { handleAgentRoute, parseJsonBody } from "@/lib/api/agentService";
import { agentOrchestrator } from "@/lib/agents/orchestrator";

const sessionTuningSchema = z.object({
  instruction: z.string().trim().min(1, "Instruction is required."),
  splitLabel: z.string().trim().optional(),
  focus: z.string().trim().optional(),
  currentExercises: z
    .array(
      z.object({
        exerciseName: z.string().trim().min(1),
        prescribedSets: z.number().int().min(1).max(12),
        prescribedRepRange: z.string().trim().min(1),
        prescribedRpe: z.number().min(1).max(10),
        notes: z.string().trim().optional(),
      }),
    )
    .min(1, "At least one exercise is required."),
});

export async function POST(request: Request) {
  return handleAgentRoute<z.infer<typeof sessionTuningSchema>>({
    request,
    routeKey: "session-tune",
    parseInput: parseJsonBody(sessionTuningSchema),
    handler: async ({ user, input }) =>
      agentOrchestrator.runSessionTuning(user.id, {
        instruction: input.instruction,
        splitLabel: input.splitLabel,
        focus: input.focus,
        currentExercises: input.currentExercises,
      }),
  });
}
