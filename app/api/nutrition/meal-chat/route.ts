import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUserId } from "@/lib/auth";
import { generateStructuredOutputWithTrace } from "@/lib/llm/structured";

const messageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(800),
});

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

// Chat mode schema — recipe optional, still gathering info
const chatSchema = z.object({
  reply: z.string().min(1).max(400),
  question: z.string().min(1).max(200),
});

// Generate mode schema — recipe is always required
const generateSchema = z.object({
  intro: z.string().min(1).max(200),
  recipe: recipeSchema,
});

export type MealChatRecipe = z.infer<typeof recipeSchema>;
export type MealChatResponse =
  | { done: false; reply: string }
  | { done: true; reply: string; recipe: MealChatRecipe };

const FALLBACK_QUESTIONS = [
  "What are you in the mood for this week — something hearty like chicken and rice, or lighter like a salad bowl?",
  "What key ingredients do you have on hand, and do you eat meat or keeping it plant-based?",
];

export async function POST(request: Request) {
  try {
    const userId = await getSessionUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const body = (await request.json()) as unknown;
    const parsed = z
      .object({
        messages: z.array(messageSchema).max(20),
        pantryItems: z.array(z.string().max(60)).max(100).default([]),
        nutritionGoal: z.string().max(20).nullable().optional(),
      })
      .safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }

    const { messages, pantryItems, nutritionGoal } = parsed.data;
    const userTurnCount = messages.filter((m) => m.role === "user").length;

    const pantryLine =
      pantryItems.length > 0
        ? `User's pantry: ${pantryItems.slice(0, 40).join(", ")}`
        : "User's pantry: not specified";

    const goalLine = nutritionGoal ? `User fitness goal: ${nutritionGoal}` : null;

    const conversationText = messages
      .map((m) => `${m.role === "user" ? "User" : "Coach"}: ${m.content}`)
      .join("\n");

    // ── Generate mode: 2+ user messages → always produce a full recipe ──
    if (userTurnCount >= 2) {
      const result = await generateStructuredOutputWithTrace({
        promptFileName: "meal-chat-agent.md",
        userPrompt: [
          pantryLine,
          goalLine,
          "Conversation so far:",
          conversationText,
          "",
          "The user has given you enough context. Generate the complete meal prep recipe now.",
          "Return JSON with ALL fields filled: { intro, recipe: { title, summary, ingredients, method, tips, storageNote, servings, estimatedMinutes, mealType } }",
          "ingredients must include amounts (e.g. '500g chicken breast').",
          "method must be step-by-step and beginner-friendly.",
          "storageNote must say how to store and how long it keeps.",
          "servings should be 4–6 for batch cooking.",
        ]
          .filter(Boolean)
          .join("\n"),
        schema: generateSchema,
        temperature: 0.3,
        maxOutputTokens: 1600,
      });

      if (!result.data) {
        return NextResponse.json({
          done: false,
          reply: "Give me one more second — tell me one thing: how many days do you want to prep for?",
        } satisfies MealChatResponse);
      }

      return NextResponse.json({
        done: true,
        reply: result.data.intro,
        recipe: result.data.recipe,
      } satisfies MealChatResponse);
    }

    // ── Chat mode: still gathering info ──
    const result = await generateStructuredOutputWithTrace({
      promptFileName: "meal-chat-agent.md",
      userPrompt: [
        pantryLine,
        goalLine,
        `User has sent ${userTurnCount} message${userTurnCount === 1 ? "" : "s"} so far. Ask ONE short follow-up question to gather more context before generating the recipe.`,
        "Conversation so far:",
        conversationText,
        "",
        "Return JSON: { reply: <your full message to the user>, question: <the key question you are asking> }",
        "Return JSON only.",
      ]
        .filter(Boolean)
        .join("\n"),
      schema: chatSchema,
      temperature: 0.5,
      maxOutputTokens: 300,
    });

    const fallback = FALLBACK_QUESTIONS[Math.min(userTurnCount, FALLBACK_QUESTIONS.length - 1)];

    return NextResponse.json({
      done: false,
      reply: result.data?.reply ?? fallback,
    } satisfies MealChatResponse);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to process request." },
      { status: 500 },
    );
  }
}
