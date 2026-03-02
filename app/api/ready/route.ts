import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getStorageDriver } from "@/lib/storage";

export async function GET() {
  try {
    getStorageDriver();

    await prisma.user.count({
      where: {
        id: "__healthcheck__",
      },
    });

    return NextResponse.json({
      status: "ready",
      app: "Overload Coach Agent API",
      database: "ok",
      storage: "ok",
    });
  } catch (error) {
    return NextResponse.json(
      {
        status: "error",
        app: "Overload Coach Agent API",
        database: "unavailable_or_storage_invalid",
        error: error instanceof Error ? error.message : "Unknown readiness failure.",
      },
      { status: 503 },
    );
  }
}
