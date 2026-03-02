import { spawn, spawnSync } from "node:child_process";

function runMigrationsIfEnabled() {
  const shouldRunMigrations = (process.env.RUN_PRISMA_MIGRATE ?? "true").toLowerCase() !== "false";
  if (!shouldRunMigrations) {
    return;
  }

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL must be set before starting the production server.");
  }

  const result = spawnSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy", "--schema", "prisma/schema.prisma"],
    {
      stdio: "inherit",
      env: process.env,
    },
  );

  if (result.status !== 0) {
    throw new Error(`Prisma migrate deploy failed with exit code ${result.status ?? "unknown"}.`);
  }
}

try {
  runMigrationsIfEnabled();

  const server = spawn(process.execPath, ["server.js"], {
    stdio: "inherit",
    env: process.env,
  });

  server.on("exit", (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }
    process.exit(code ?? 0);
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : "Failed to start production server.");
  process.exit(1);
}
