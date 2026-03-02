import type { ReactNode } from "react";
import { ProtectedHeader } from "@/components/ProtectedHeader";
import { SidebarNav } from "@/components/SidebarNav";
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
        <div className="p-4 md:p-5">
          <div className="app-shell">
            <ProtectedHeader />
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
