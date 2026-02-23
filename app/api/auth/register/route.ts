import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { checkAuthRateLimit, clearAuthFailures, recordAuthFailure } from "@/lib/authRateLimit";
import { isPasswordStrong, registerPayloadSchema } from "@/lib/authValidation";
import { hashPassword, createSessionToken, setSessionCookie } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getClientIp, isTrustedOrigin } from "@/lib/requestSecurity";

function rateLimitedResponse(retryAfterMs: number) {
  const retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return NextResponse.json(
    { error: "Too many attempts. Please try again shortly." },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSeconds),
      },
    },
  );
}

export async function POST(request: Request) {
  try {
    if (!isTrustedOrigin(request)) {
      return NextResponse.json({ error: "Untrusted request origin." }, { status: 403 });
    }

    const parsed = registerPayloadSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }

    const clientIp = getClientIp(request);
    const authRateLimitKey = `register:${clientIp}:${parsed.data.email}`;
    const initialRateLimit = checkAuthRateLimit(authRateLimitKey);
    if (!initialRateLimit.allowed) {
      return rateLimitedResponse(initialRateLimit.retryAfterMs);
    }

    if (!isPasswordStrong(parsed.data.password)) {
      return NextResponse.json(
        {
          error:
            "Password must be at least 12 characters and include uppercase, lowercase, number, and special character.",
        },
        { status: 400 },
      );
    }

    const existing = await prisma.user.findUnique({ where: { email: parsed.data.email } });
    if (existing) {
      const postFailureLimit = recordAuthFailure(authRateLimitKey);
      if (!postFailureLimit.allowed) {
        return rateLimitedResponse(postFailureLimit.retryAfterMs);
      }
      return NextResponse.json({ error: "Email already in use." }, { status: 409 });
    }

    const userCount = await prisma.user.count();
    const isFirstUser = userCount === 0;

    const passwordHash = await hashPassword(parsed.data.password);
    const user = await prisma.user.create({
      data: {
        email: parsed.data.email,
        passwordHash,
        name: parsed.data.name ?? null,
        role: isFirstUser ? UserRole.ADMIN : UserRole.USER,
        loginEnabled: true,
        canManageUsers: isFirstUser,
        canViewAgentRunLogs: isFirstUser,
      },
    });

    clearAuthFailures(authRateLimitKey);

    const token = await createSessionToken(user.id, {
      ipAddress: clientIp,
      userAgent: request.headers.get("user-agent"),
    });
    await setSessionCookie(token);

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
      },
      nextPath: "/onboarding",
      isFirstUser,
    });
  } catch (error) {
    console.error("Registration error", error);
    return NextResponse.json(
      { error: "Failed to register. Please try again." },
      { status: 500 },
    );
  }
}
