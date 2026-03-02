import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { createSessionToken, hashPassword, setSessionCookie } from "@/lib/auth";
import {
  exchangeGoogleCode,
  getGoogleOauthCookieName,
  isGoogleOauthConfigured,
  readGoogleOauthCookie,
  verifyGoogleIdToken,
} from "@/lib/oauth/google";
import { prisma } from "@/lib/prisma";
import { getClientIp, getPreferredAppOrigin } from "@/lib/requestSecurity";

function buildAuthRedirect(request: Request, error: string) {
  const url = new URL("/auth", getPreferredAppOrigin(request));
  url.searchParams.set("error", error);
  return NextResponse.redirect(url);
}

function buildNextPath(hasOnboardingData: boolean) {
  return hasOnboardingData ? "/calendar" : "/onboarding";
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  const oauthError = url.searchParams.get("error");
  const cookieValue = request.headers.get("cookie")
    ?.split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${getGoogleOauthCookieName()}=`))
    ?.slice(getGoogleOauthCookieName().length + 1);

  const clearAndRedirect = (error: string) => {
    const response = buildAuthRedirect(request, error);
    response.cookies.delete(getGoogleOauthCookieName());
    return response;
  };

  try {
    if (!isGoogleOauthConfigured()) {
      return clearAndRedirect("google_not_configured");
    }

    if (oauthError) {
      return clearAndRedirect("google_access_denied");
    }

    const oauthCookie = readGoogleOauthCookie(cookieValue);
    if (!oauthCookie || !state || oauthCookie.state !== state || !code) {
      return clearAndRedirect("google_state_invalid");
    }

    const idToken = await exchangeGoogleCode(request, code, oauthCookie.verifier);
    const claims = await verifyGoogleIdToken(idToken);
    const email = claims.email?.trim().toLowerCase();

    if (!email || claims.email_verified !== true) {
      return clearAndRedirect("google_email_unverified");
    }

    let user = await prisma.user.findUnique({
      where: { googleSubject: claims.sub },
    });

    if (!user) {
      const existingEmailUser = await prisma.user.findUnique({
        where: { email },
      });

      if (existingEmailUser) {
        if (existingEmailUser.googleSubject && existingEmailUser.googleSubject !== claims.sub) {
          return clearAndRedirect("google_account_conflict");
        }

        user = await prisma.user.update({
          where: { id: existingEmailUser.id },
          data: {
            googleSubject: claims.sub,
            name: existingEmailUser.name ?? claims.name ?? null,
            avatarUrl: claims.picture ?? existingEmailUser.avatarUrl ?? null,
          },
        });
      } else {
        const userCount = await prisma.user.count();
        const isFirstUser = userCount === 0;
        const passwordHash = await hashPassword(randomBytes(32).toString("hex"));

        user = await prisma.user.create({
          data: {
            email,
            passwordHash,
            googleSubject: claims.sub,
            name: claims.name ?? null,
            avatarUrl: claims.picture ?? null,
            role: isFirstUser ? UserRole.ADMIN : UserRole.USER,
            loginEnabled: true,
            canManageUsers: isFirstUser,
            canViewAgentRunLogs: isFirstUser,
          },
        });
      }
    } else {
      user = await prisma.user.update({
        where: { id: user.id },
        data: {
          name: user.name ?? claims.name ?? null,
          avatarUrl: claims.picture ?? user.avatarUrl ?? null,
        },
      });
    }

    if (!user.loginEnabled) {
      return clearAndRedirect("google_login_disabled");
    }

    const hasOnboardingData = await prisma.goalProfile.findFirst({
      where: {
        userId: user.id,
        isActive: true,
      },
      select: { id: true },
    });

    const token = await createSessionToken(user.id, {
      ipAddress: getClientIp(request),
      userAgent: request.headers.get("user-agent"),
    });
    await setSessionCookie(token);

    const response = NextResponse.redirect(new URL(buildNextPath(Boolean(hasOnboardingData)), getPreferredAppOrigin(request)));
    response.cookies.delete(getGoogleOauthCookieName());
    return response;
  } catch (error) {
    console.error("Google OAuth callback error", error);
    return clearAndRedirect("google_callback_failed");
  }
}
