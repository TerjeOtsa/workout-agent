import bcrypt from "bcryptjs";
import { createHmac, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

const SESSION_COOKIE = "oc_session";
const SESSION_TTL_SECONDS = parsePositiveInt(process.env.SESSION_TTL_DAYS, 14) * 24 * 60 * 60;
const SESSION_MAX_ACTIVE = parsePositiveInt(process.env.SESSION_MAX_ACTIVE, 5);
const SESSION_TOUCH_INTERVAL_SECONDS = parsePositiveInt(process.env.SESSION_TOUCH_INTERVAL_SECONDS, 300);
const BCRYPT_ROUNDS = parsePositiveInt(process.env.PASSWORD_BCRYPT_ROUNDS, 12);
const DEFAULT_SECRET = "replace-me-in-production-overload-coach";

function parsePositiveInt(raw: string | undefined, fallback: number) {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }
  return Math.floor(parsed);
}

function getSecret() {
  return process.env.SESSION_SECRET ?? DEFAULT_SECRET;
}

function hashSessionToken(token: string) {
  return createHmac("sha256", getSecret()).update(token).digest("hex");
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export type SessionContext = {
  userAgent?: string | null;
  ipAddress?: string | null;
};

async function pruneOldSessions(userId: string) {
  const now = new Date();
  await prisma.session.deleteMany({
    where: {
      OR: [{ expiresAt: { lt: now } }, { revokedAt: { not: null } }],
    },
  });

  const activeSessions = await prisma.session.findMany({
    where: {
      userId,
      revokedAt: null,
      expiresAt: {
        gt: now,
      },
    },
    orderBy: [{ lastSeenAt: "desc" }, { createdAt: "desc" }],
    select: { id: true },
  });

  if (activeSessions.length <= SESSION_MAX_ACTIVE) {
    return;
  }

  const extraSessions = activeSessions.slice(SESSION_MAX_ACTIVE);
  await prisma.session.deleteMany({
    where: {
      id: {
        in: extraSessions.map((session) => session.id),
      },
    },
  });
}

export async function createSessionToken(userId: string, context?: SessionContext) {
  const token = randomBytes(48).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_SECONDS * 1000);

  await prisma.session.create({
    data: {
      userId,
      tokenHash: hashSessionToken(token),
      userAgent: context?.userAgent?.slice(0, 512) || null,
      ipAddress: context?.ipAddress?.slice(0, 128) || null,
      expiresAt,
      lastSeenAt: now,
    },
  });

  await pruneOldSessions(userId);

  return token;
}

export async function setSessionCookie(token: string) {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    // OAuth callbacks arrive through a cross-site redirect, so Strict breaks the first app redirect after login.
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    priority: "high",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
}

export async function getRawSessionToken() {
  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE)?.value ?? null;
}

export async function revokeSessionToken(sessionToken: string) {
  await prisma.session.updateMany({
    where: {
      tokenHash: hashSessionToken(sessionToken),
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
}

export async function clearSessionCookie(options: { revoke?: boolean } = {}) {
  const token = await getRawSessionToken();
  if (options.revoke && token) {
    await revokeSessionToken(token);
  }
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

export async function getSessionUserId() {
  try {
    const token = await getRawSessionToken();
    if (!token) {
      return null;
    }

    const session = await prisma.session.findUnique({
      where: { tokenHash: hashSessionToken(token) },
      select: {
        id: true,
        userId: true,
        revokedAt: true,
        expiresAt: true,
        lastSeenAt: true,
      },
    });

    if (!session) {
      return null;
    }

    const now = new Date();
    if (session.revokedAt || session.expiresAt <= now) {
      return null;
    }

    if ((now.getTime() - session.lastSeenAt.getTime()) / 1000 >= SESSION_TOUCH_INTERVAL_SECONDS) {
      void prisma.session
        .update({
          where: { id: session.id },
          data: { lastSeenAt: now },
        })
        .catch(() => {});
    }

    return session.userId;
  } catch {
    return null;
  }
}

export async function getCurrentUser() {
  const userId = await getSessionUserId();
  if (!userId) {
    return null;
  }
  return prisma.user.findUnique({
    where: { id: userId },
  });
}

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/auth");
  }
  if (!user.loginEnabled) {
    redirect("/auth");
  }
  return user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "ADMIN" && !user.canManageUsers) {
    redirect("/calendar");
  }
  return user;
}
