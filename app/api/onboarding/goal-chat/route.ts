import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUserId } from "@/lib/auth";
import { generateStructuredOutputWithTrace } from "@/lib/llm/structured";

const messageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(1000),
});

// Chat mode — still gathering information
const chatSchema = z.object({
  reply: z.string().min(1).max(500),
});

// Generate mode — enough info collected, produce the full brief
const generateSchema = z.object({
  reply: z.string().min(1).max(400),
  rawText: z.string().min(20).max(1200),
});

export type GoalChatResponse =
  | { done: false; reply: string }
  | { done: true; reply: string; rawText: string };

const FALLBACK_QUESTIONS = [
  "What kind of exercise are you looking to do? For example: gym workouts, running, yoga, home bodyweight, cycling — or a mix of a few things?",
  "How active are you at the moment? No wrong answer — total beginner, a bit here and there, or fairly consistent?",
  "What's the main thing you're hoping to get out of this — lose weight, build strength, train for a specific event, or just feel better day to day?",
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
        messages: z.array(messageSchema).max(30),
      })
      .safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request." }, { status: 400 });
    }

    const { messages } = parsed.data;
    const userTurnCount = messages.filter((m) => m.role === "user").length;

    const conversationText = messages
      .map((m) => `${m.role === "user" ? "User" : "Coach"}: ${m.content}`)
      .join("\n");

    // ── Generate mode: 3+ user messages → always produce the full rawText brief ──
    if (userTurnCount >= 3) {
      const result = await generateStructuredOutputWithTrace({
        promptFileName: "onboarding-chat-agent.md",
        userPrompt: [
          "Conversation so far:",
          conversationText,
          "",
          "You now have enough context. Generate the full goal brief now.",
          "Return JSON: { reply: <warm 2-3 sentence confirmation>, rawText: <thorough plain-language brief for the plan generator> }",
          "rawText must include: activity type(s), fitness level, main goal, any target event, days/week, session length, equipment, injuries/limitations, program duration.",
        ].join("\n"),
        schema: generateSchema,
        temperature: 0.3,
        maxOutputTokens: 600,
      });

      if (!result.data) {
        // Couldn't generate — ask one more question
        return NextResponse.json({
          done: false,
          reply: "Almost there! One last thing — how many days a week are you hoping to train, and roughly how long do you have per session?",
        } satisfies GoalChatResponse);
      }

      return NextResponse.json({
        done: true,
        reply: result.data.reply,
        rawText: result.data.rawText,
      } satisfies GoalChatResponse);
    }

    // ── Chat mode: still gathering info ──
    const result = await generateStructuredOutputWithTrace({
      promptFileName: "onboarding-chat-agent.md",
      userPrompt: [
        `User has sent ${userTurnCount} message${userTurnCount === 1 ? "" : "s"} so far. Ask ONE short follow-up question to gather the most important missing context.`,
        "Conversation so far:",
        conversationText,
        "",
        "Return JSON: { reply: <your message — one question only> }",
      ].join("\n"),
      schema: chatSchema,
      temperature: 0.5,
      maxOutputTokens: 200,
    });

    const fallback = FALLBACK_QUESTIONS[Math.min(userTurnCount, FALLBACK_QUESTIONS.length - 1)];

    return NextResponse.json({
      done: false,
      reply: result.data?.reply ?? fallback,
    } satisfies GoalChatResponse);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to process request." },
      { status: 500 },
    );
  }
}
