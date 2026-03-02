-- CreateTable
CREATE TABLE "WeekRegenCounter" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "dateKey" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "WeekRegenCounter_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "WeekRegenCounter_userId_dateKey_idx" ON "WeekRegenCounter"("userId", "dateKey");

-- CreateIndex
CREATE UNIQUE INDEX "WeekRegenCounter_userId_dateKey_key" ON "WeekRegenCounter"("userId", "dateKey");
