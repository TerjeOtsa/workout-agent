import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUserId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateStructuredOutputWithTrace } from "@/lib/llm/structured";

const recipeSchema = z.object({
  title: z.string().min(1).max(80),
  summary: z.string().min(1).max(200),
  ingredients: z.array(z.string().min(1)).min(2).max(20),
  method: z.array(z.string().min(1)).min(2).max(16),
  tips: z.array(z.string().min(1)).max(5),
  storageNote: z.string().min(1).max(200),
  servings: z.number().int().min(1).max(20),
  estimatedMinutes: z.number().int().min(5).max(240),
  mealType: z.enum(["breakfast", "lunch", "dinner", "snack", "any"]),
});

const adjustSchema = z.object({
  summary: z.string().min(1).max(200),
  recipe: recipeSchema,
});

export type RecipeAdjustResponse = {
  summary: string;
  recipe: z.infer<typeof recipeSchema>;
};

export async function POST(request: Request) {
  try {
    const userId = await getSessionUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const body = (await request.json()) as unknown;
    const parsed = z
      .object({
        instruction: z.string().min(1).max(600),
        recipe: recipeSchema,
      })
      .safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }

    const { instruction, recipe } = parsed.data;

    const activeCritiques = await prisma.planCritique.findMany({
      where: { userId, isActive: true },
      select: { text: true },
      orderBy: { createdAt: "asc" },
    });
    const critiqueTexts = activeCritiques.map((c) => c.text);

    const result = await generateStructuredOutputWithTrace({
      promptFileName: "meal-chat-agent.md",
      userPrompt: [
        "You are adjusting an existing meal prep recipe based on the user's instruction.",
        "",
        "Current recipe:",
        JSON.stringify(recipe, null, 2),
        "",
        `User instruction: ${instruction}`,
        "",
        critiqueTexts.length > 0
          ? `Saved user preferences (always respect these):\n${critiqueTexts.map((c) => `- ${c}`).join("\n")}`
          : null,
        "",
        "Rules:",
        "- Apply the instruction directly. Change only what is asked.",
        "- Keep what is good — do not rewrite unrelated parts of the recipe.",
        "- Maintain batch-cook quantities (4–6 servings) unless the instruction changes serving count.",
        "- Keep all fields: title, summary, ingredients (with amounts), method, tips, storageNote, servings, estimatedMinutes, mealType.",
        "- summary: one short sentence describing what changed.",
        "",
        "Return JSON only: { summary, recipe: { title, summary, ingredients, method, tips, storageNote, servings, estimatedMinutes, mealType } }",
      ]
        .filter((line) => line !== null)
        .join("\n"),
      schema: adjustSchema,
      temperature: 0.2,
      maxOutputTokens: 1600,
    });

    if (!result.data) {
      return NextResponse.json(
        { error: "Could not adjust recipe. Try rephrasing your instruction." },
        { status: 422 },
      );
    }

    return NextResponse.json(result.data satisfies RecipeAdjustResponse);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to adjust recipe." },
      { status: 500 },
    );
  }
}
