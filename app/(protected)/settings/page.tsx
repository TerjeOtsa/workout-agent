import { ActivityLevel, UserGoal } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { Card } from "@/components/Card";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

async function updateSettingsAction(formData: FormData) {
  "use server";
  const user = await requireUser();
  const sex = String(formData.get("sex") || "").trim();
  const age = Number(formData.get("age"));
  const heightCm = Number(formData.get("heightCm"));
  const activityLevel = String(formData.get("activityLevel")) as ActivityLevel;
  const nutritionGoal = String(formData.get("nutritionGoal")) as UserGoal;
  const targetRateKgPerWeek = Number(formData.get("targetRateKgPerWeek"));
  const calorieTargetOverride = Number(formData.get("calorieTargetOverride"));

  await prisma.user.update({
    where: { id: user.id },
    data: {
      sex: sex || null,
      age: Number.isFinite(age) ? age : null,
      heightCm: Number.isFinite(heightCm) ? heightCm : null,
      activityLevel: Object.values(ActivityLevel).includes(activityLevel) ? activityLevel : user.activityLevel,
      nutritionGoal: Object.values(UserGoal).includes(nutritionGoal) ? nutritionGoal : user.nutritionGoal,
      targetRateKgPerWeek: Number.isFinite(targetRateKgPerWeek) ? targetRateKgPerWeek : null,
      calorieTargetOverride: Number.isFinite(calorieTargetOverride) ? calorieTargetOverride : null,
    },
  });

  const equipmentRaw = String(formData.get("equipment") || "");
  const sessionMinutes = Number(formData.get("sessionMinutes"));
  const equipment = equipmentRaw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  const activeGoal = await prisma.goalProfile.findFirst({
    where: { userId: user.id, isActive: true },
    orderBy: { createdAt: "desc" },
  });

  if (activeGoal) {
    await prisma.goalProfile.update({
      where: { id: activeGoal.id },
      data: {
        equipment,
        sessionMinutes: Number.isFinite(sessionMinutes) ? sessionMinutes : activeGoal.sessionMinutes,
        structuredGoal: {
          ...(activeGoal.structuredGoal as Record<string, unknown>),
          equipment,
          sessionMinutes: Number.isFinite(sessionMinutes) ? sessionMinutes : activeGoal.sessionMinutes,
        },
      },
    });
  }

  revalidatePath("/settings");
  revalidatePath("/nutrition");
  revalidatePath("/onboarding");
}

export default async function SettingsPage() {
  const user = await requireUser();
  const goal = await prisma.goalProfile.findFirst({
    where: { userId: user.id, isActive: true },
    orderBy: { createdAt: "desc" },
  });

  return (
    <main className="space-y-4">
      <Card title="User Profile" subtitle="Update your training and nutrition profile used to personalize your plans.">
        <form action={updateSettingsAction} className="grid gap-4 lg:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm text-slate-600">Sex (optional)</span>
            <input
              name="sex"
              defaultValue={user.sex ?? ""}
              placeholder="male/female/other"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm text-slate-600">Age</span>
            <input
              name="age"
              type="number"
              min={0}
              defaultValue={user.age ?? ""}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm text-slate-600">Height (cm)</span>
            <input
              name="heightCm"
              type="number"
              min={0}
              defaultValue={user.heightCm ?? ""}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm text-slate-600">Activity Level</span>
            <select
              name="activityLevel"
              defaultValue={user.activityLevel}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            >
              {Object.values(ActivityLevel).map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm text-slate-600">Nutrition Goal</span>
            <select
              name="nutritionGoal"
              defaultValue={user.nutritionGoal}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            >
              {Object.values(UserGoal).map((goalValue) => (
                <option key={goalValue} value={goalValue}>
                  {goalValue}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm text-slate-600">Target Rate (kg/week)</span>
            <input
              name="targetRateKgPerWeek"
              type="number"
              step="0.05"
              defaultValue={user.targetRateKgPerWeek ?? ""}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm text-slate-600">Calorie Target Override</span>
            <input
              name="calorieTargetOverride"
              type="number"
              min={0}
              defaultValue={user.calorieTargetOverride ?? ""}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm text-slate-600">Session Minutes</span>
            <input
              name="sessionMinutes"
              type="number"
              min={20}
              defaultValue={goal?.sessionMinutes ?? 45}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <label className="block lg:col-span-2">
            <span className="mb-1 block text-sm text-slate-600">Equipment (separate items with commas)</span>
            <input
              name="equipment"
              defaultValue={(goal?.equipment as string[] | null)?.join(", ") ?? ""}
              placeholder="home gym, dumbbells, barbell"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <button type="submit" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white">
            Save Profile
          </button>
        </form>
      </Card>
    </main>
  );
}
