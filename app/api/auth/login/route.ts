import { NextResponse } from "next/server";
import { checkAuthRateLimit, clearAuthFailures, recordAuthFailure } from "@/lib/authRateLimit";
import { loginPayloadSchema } from "@/lib/authValidation";
import { createSessionToken, setSessionCookie, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getClientIp, isTrustedOrigin } from "@/lib/requestSecurity";

const DUMMY_PASSWORD_HASH = "$2b$12$SB0LUlegngl.cSE/StONZu/vNZ7T8290oJjGjSFHI6.qKgZOqRUV6";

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

    const parsed = loginPayloadSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }

    const email = parsed.data.email;
    const password = parsed.data.password;
    const clientIp = getClientIp(request);
    const authRateLimitKey = `login:${clientIp}:${email}`;

    const initialRateLimit = checkAuthRateLimit(authRateLimitKey);
    if (!initialRateLimit.allowed) {
      return rateLimitedResponse(initialRateLimit.retryAfterMs);
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        passwordHash: true,
        loginEnabled: true,
      },
    });

    const comparedHash = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
    const isValid = await verifyPassword(password, comparedHash);

    if (!user || !isValid) {
      const postFailureLimit = recordAuthFailure(authRateLimitKey);
      if (!postFailureLimit.allowed) {
        return rateLimitedResponse(postFailureLimit.retryAfterMs);
      }
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    if (!user.loginEnabled) {
      return NextResponse.json({ error: "Login is disabled for this account." }, { status: 403 });
    }

    clearAuthFailures(authRateLimitKey);

    const hasOnboardingData = await prisma.goalProfile.findFirst({
      where: {
        userId: user.id,
        isActive: true,
      },
      select: { id: true },
    });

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
      nextPath: hasOnboardingData ? "/calendar" : "/onboarding",
    });
  } catch (error) {
    console.error("Login error", error);
    return NextResponse.json(
      { error: "Login failed. Please try again." },
      { status: 500 },
    );
  }
}
