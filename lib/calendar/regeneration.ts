import { Prisma } from "@prisma/client";
import { format, startOfDay } from "date-fns";
import { prisma } from "@/lib/prisma";

type RegenerationUsage = {
  limit: number;
  used: number;
  remaining: number;
  dateKey: string;
};

function parseDailyLimit(raw: string | undefined) {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 20;
  }
  return Math.floor(parsed);
}

export function getDailyWeekRegenerationLimit() {
  return parseDailyLimit(process.env.WEEK_REGEN_DAILY_LIMIT);
}

function getDateKey(date = new Date()) {
  return format(startOfDay(date), "yyyy-MM-dd");
}

function isMissingCounterTableError(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === "P2021" || error.code === "P2022";
  }
  if (error instanceof Error) {
    const message = error.message.toLowerCase();
    return message.includes("no such table") && message.includes("weekregencounter");
  }
  return false;
}

async function ensureWeekRegenCounterTable() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "WeekRegenCounter" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "userId" TEXT NOT NULL,
      "dateKey" TEXT NOT NULL,
      "count" INTEGER NOT NULL DEFAULT 0,
      "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "WeekRegenCounter_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
    );
  `);
  await prisma.$executeRawUnsafe(
    `CREATE UNIQUE INDEX IF NOT EXISTS "WeekRegenCounter_userId_dateKey_key" ON "WeekRegenCounter"("userId", "dateKey");`,
  );
  await prisma.$executeRawUnsafe(
    `CREATE INDEX IF NOT EXISTS "WeekRegenCounter_userId_dateKey_idx" ON "WeekRegenCounter"("userId", "dateKey");`,
  );
}

async function withCounterTableRetry<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (!isMissingCounterTableError(error)) {
      throw error;
    }
    await ensureWeekRegenCounterTable();
    return operation();
  }
}

function fallbackUsage(dateKey: string): RegenerationUsage {
  const limit = getDailyWeekRegenerationLimit();
  return {
    limit,
    used: 0,
    remaining: limit,
    dateKey,
  };
}

export async function getWeekRegenerationUsage(userId: string, date = new Date()): Promise<RegenerationUsage> {
  const limit = getDailyWeekRegenerationLimit();
  const dateKey = getDateKey(date);

  try {
    const counter = await withCounterTableRetry(() =>
      prisma.weekRegenCounter.findUnique({
        where: {
          userId_dateKey: {
            userId,
            dateKey,
          },
        },
        select: {
          count: true,
        },
      }),
    );
    const used = counter?.count ?? 0;
    return {
      limit,
      used,
      remaining: Math.max(0, limit - used),
      dateKey,
    };
  } catch {
    return fallbackUsage(dateKey);
  }
}

export async function consumeWeekRegeneration(
  userId: string,
  date = new Date(),
): Promise<RegenerationUsage & { allowed: boolean }> {
  const limit = getDailyWeekRegenerationLimit();
  const dateKey = getDateKey(date);

  try {
    return await withCounterTableRetry(() =>
      prisma.$transaction(async (tx) => {
        const existing = await tx.weekRegenCounter.findUnique({
          where: {
            userId_dateKey: {
              userId,
              dateKey,
            },
          },
        });

        const currentCount = existing?.count ?? 0;
        if (currentCount >= limit) {
          return {
            allowed: false,
            limit,
            used: currentCount,
            remaining: 0,
            dateKey,
          };
        }

        const updated = existing
          ? await tx.weekRegenCounter.update({
              where: { id: existing.id },
              data: { count: { increment: 1 } },
              select: { count: true },
            })
          : await tx.weekRegenCounter.create({
              data: {
                userId,
                dateKey,
                count: 1,
              },
              select: { count: true },
            });

        return {
          allowed: true,
          limit,
          used: updated.count,
          remaining: Math.max(0, limit - updated.count),
          dateKey,
        };
      }),
    );
  } catch {
    const fallback = fallbackUsage(dateKey);
    return {
      ...fallback,
      allowed: true,
    };
  }
}
