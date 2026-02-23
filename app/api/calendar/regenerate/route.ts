import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { startOfDay, subDays } from "date-fns";
import { agentOrchestrator } from "@/lib/agents/orchestrator";
import { getSessionUserId } from "@/lib/auth";
import { consumeWeekRegeneration } from "@/lib/calendar/regeneration";
import { prisma } from "@/lib/prisma";

export async function POST() {
  try {
    const userId = await getSessionUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const activeGoal = await prisma.goalProfile.findFirst({
      where: { userId, isActive: true },
      orderBy: { createdAt: "desc" },
      select: { rawText: true },
    });

    if (!activeGoal) {
      return NextResponse.json(
        { error: "No active goal found. Complete onboarding before regenerating." },
        { status: 400 },
      );
    }

    const usage = await consumeWeekRegeneration(userId);
    if (!usage.allowed) {
      return NextResponse.json(
        {
          error: `Daily regenerate limit reached (${usage.limit}). Try again tomorrow.`,
          usage,
        },
        { status: 429 },
      );
    }

    const today = startOfDay(new Date());
    const hadWeek = await prisma.calendarWeek.findFirst({
      where: {
        userId,
        startDate: {
          lte: today,
          gte: subDays(today, 6),
        },
      },
      select: { id: true },
      orderBy: { startDate: "desc" },
    });

    await agentOrchestrator.runOnboarding(userId, activeGoal.rawText, {
      referenceDate: today,
    });

    revalidatePath("/calendar");
    revalidatePath("/workout");
    revalidatePath("/progress");
    revalidatePath("/nutrition");

    return NextResponse.json({
      ok: true,
      usage,
      message: hadWeek
        ? "Week regenerated from today and existing week plan was recreated."
        : "Week generated from today.",
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to regenerate week." },
      { status: 500 },
    );
  }
}
