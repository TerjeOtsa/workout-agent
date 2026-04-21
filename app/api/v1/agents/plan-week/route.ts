import { revalidatePath } from "next/cache";
import { z } from "zod";
import { handleAgentRoute, parseJsonBody } from "@/lib/api/agentService";
import { agentOrchestrator } from "@/lib/agents/orchestrator";

const planWeekSchema = z.object({
  rawText: z.string().trim().min(1, "Training prompt is required."),
  referenceDate: z.string().trim().optional(),
  durationWeeks: z.number().int().min(1).max(16).optional(),
  structuredOverrides: z
    .object({
      frequencyMin: z.number().int().min(1).max(7).nullable().optional(),
      frequencyMax: z.number().int().min(1).max(7).nullable().optional(),
      preferredSplit: z.enum(["PPL", "UPPER_LOWER", "FULL_BODY", "CUSTOM"]).nullable().optional(),
      sessionMinutes: z.number().int().min(20).max(180).nullable().optional(),
      equipment: z.array(z.string().trim().min(1)).optional(),
      primaryGoals: z.array(z.string().trim().min(1)).optional(),
      focusAreas: z.array(z.string().trim().min(1)).optional(),
      likedExercises: z.array(z.string().trim().min(1)).optional(),
      dislikedExercises: z.array(z.string().trim().min(1)).optional(),
      injuries: z.array(z.string().trim().min(1)).optional(),
      painMentions: z.array(z.string().trim().min(1)).optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  return handleAgentRoute<z.infer<typeof planWeekSchema>>({
    request,
    routeKey: "plan-week",
    parseInput: parseJsonBody(planWeekSchema),
    handler: async ({ user, input }) => {
      const referenceDate = input.referenceDate ? new Date(input.referenceDate) : undefined;
      const result = await agentOrchestrator.runOnboarding(user.id, input.rawText, {
        referenceDate: referenceDate && !Number.isNaN(referenceDate.getTime()) ? referenceDate : undefined,
        durationWeeks: input.durationWeeks,
        structuredOverrides: input.structuredOverrides,
      });

      revalidatePath("/onboarding");
      revalidatePath("/calendar");
      revalidatePath("/workout");
      revalidatePath("/progress");

      return result;
    },
  });
}
