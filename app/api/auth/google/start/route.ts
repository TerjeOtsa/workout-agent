import { NextResponse } from "next/server";
import { createGoogleAuthorizationRequest, getGoogleOauthCookieName, isGoogleOauthConfigured } from "@/lib/oauth/google";
import { getPreferredAppOrigin } from "@/lib/requestSecurity";

function buildAuthRedirect(request: Request, error: string) {
  const url = new URL("/auth", getPreferredAppOrigin(request));
  url.searchParams.set("error", error);
  return NextResponse.redirect(url);
}

export async function GET(request: Request) {
  try {
    if (!isGoogleOauthConfigured()) {
      return buildAuthRedirect(request, "google_not_configured");
    }

    const { authorizationUrl, cookieValue } = await createGoogleAuthorizationRequest(request);
    const response = NextResponse.redirect(authorizationUrl);

    response.cookies.set(getGoogleOauthCookieName(), cookieValue, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 10 * 60,
    });

    return response;
  } catch (error) {
    console.error("Google OAuth start error", error);
    return buildAuthRedirect(request, "google_start_failed");
  }
}
