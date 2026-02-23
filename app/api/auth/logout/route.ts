import { NextResponse } from "next/server";
import { clearSessionCookie } from "@/lib/auth";
import { isTrustedOrigin } from "@/lib/requestSecurity";

export async function POST(request: Request) {
  if (!isTrustedOrigin(request)) {
    return NextResponse.json({ error: "Untrusted request origin." }, { status: 403 });
  }

  await clearSessionCookie({ revoke: true });
  return NextResponse.json({ ok: true });
}
