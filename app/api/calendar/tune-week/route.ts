import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { agentOrchestrator } from "@/lib/agents/orchestrator";
import { getSessionUserId } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const userId = await getSessionUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const body = (await request.json()) as { weekId?: string; instruction?: string };
    const weekId = typeof body.weekId === "string" ? body.weekId.trim() : "";
    const instruction = typeof body.instruction === "string" ? body.instruction.trim() : "";

    if (!weekId || !instruction) {
      return NextResponse.json({ error: "weekId and instruction are required." }, { status: 400 });
    }
    if (instruction.length > 600) {
      return NextResponse.json({ error: "Instruction too long (max 600 chars)." }, { status: 400 });
    }

    const result = await agentOrchestrator.runWeekTuning(userId, weekId, instruction);

    revalidatePath("/calendar");
    revalidatePath("/workout");

    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to tune week." },
      { status: 500 },
    );
  }
}
