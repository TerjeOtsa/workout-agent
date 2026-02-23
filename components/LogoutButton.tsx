"use client";

import { useRouter } from "next/navigation";

export function LogoutButton() {
  const router = useRouter();

  return (
    <button
      type="button"
      className="rounded-md border border-slate-600 px-3 py-2 text-sm font-medium text-slate-200 hover:bg-slate-800/80"
      onClick={async () => {
        await fetch("/api/auth/logout", { method: "POST" });
        router.push("/auth");
        router.refresh();
      }}
    >
      Log out
    </button>
  );
}
