import { NextResponse } from "next/server";
import { createSessionToken, setSessionCookie, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      email?: string;
      password?: string;
    };
    const email = body.email?.trim().toLowerCase();
    const password = body.password?.trim();

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return NextResponse.json({ error: "Invalid credentials." }, { status: 401 });
    }

    const isValid = await verifyPassword(password, user.passwordHash);
    if (!isValid) {
      return NextResponse.json({ error: "Invalid credentials." }, { status: 401 });
    }
    if (!user.loginEnabled) {
      return NextResponse.json({ error: "Login is disabled for this account." }, { status: 403 });
    }

    const hasOnboardingData = await prisma.goalProfile.findFirst({
      where: {
        userId: user.id,
        isActive: true,
      },
      select: { id: true },
    });

    const token = await createSessionToken(user.id);
    await setSessionCookie(token);
    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
      },
      nextPath: hasOnboardingData ? "/calendar" : "/onboarding",
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to login." },
      { status: 500 },
    );
  }
}
