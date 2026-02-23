import type { ReactNode } from "react";
import { SidebarNav } from "@/components/SidebarNav";
import { LogoutButton } from "@/components/LogoutButton";
import { requireUser } from "@/lib/auth";

export default async function ProtectedLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const user = await requireUser();
  const canAccessAdmin = user.role === "ADMIN" || user.canManageUsers;

  return (
    <div className="min-h-screen text-slate-100">
      <div className="grid min-h-screen grid-cols-1 md:grid-cols-[230px_1fr]">
        <SidebarNav showAdmin={canAccessAdmin} />
        <div className="p-4 md:p-6">
          <header className="mb-4 flex items-center justify-between rounded-xl border border-[color:var(--deep-border)] bg-[color:var(--deep-panel)] px-4 py-3 shadow-[0_10px_28px_rgba(2,6,23,0.35)] backdrop-blur-xl">
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-400">Logged in as</p>
              <p className="text-sm font-medium text-slate-100">{user.email}</p>
            </div>
            <div className="hidden rounded-full border border-teal-500/40 bg-teal-500/10 px-3 py-1 text-xs font-medium text-teal-200 md:block">
              Streak {user.workoutStreakCount} day{user.workoutStreakCount === 1 ? "" : "s"} | Best {user.workoutStreakBest}
            </div>
            <LogoutButton />
          </header>
          {children}
        </div>
      </div>
    </div>
  );
}
