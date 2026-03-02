-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'USER',
    "loginEnabled" BOOLEAN NOT NULL DEFAULT true,
    "canManageUsers" BOOLEAN NOT NULL DEFAULT false,
    "canViewAgentRunLogs" BOOLEAN NOT NULL DEFAULT false,
    "name" TEXT,
    "sex" TEXT,
    "age" INTEGER,
    "heightCm" REAL,
    "activityLevel" TEXT NOT NULL DEFAULT 'MODERATE',
    "nutritionGoal" TEXT NOT NULL DEFAULT 'MAINTAIN',
    "targetRateKgPerWeek" REAL,
    "calorieTargetOverride" INTEGER,
    "workoutStreakCount" INTEGER NOT NULL DEFAULT 0,
    "workoutStreakBest" INTEGER NOT NULL DEFAULT 0,
    "workoutStreakLastDate" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_User" ("activityLevel", "age", "calorieTargetOverride", "createdAt", "email", "heightCm", "id", "name", "nutritionGoal", "passwordHash", "sex", "targetRateKgPerWeek", "updatedAt", "workoutStreakBest", "workoutStreakCount", "workoutStreakLastDate") SELECT "activityLevel", "age", "calorieTargetOverride", "createdAt", "email", "heightCm", "id", "name", "nutritionGoal", "passwordHash", "sex", "targetRateKgPerWeek", "updatedAt", "workoutStreakBest", "workoutStreakCount", "workoutStreakLastDate" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
