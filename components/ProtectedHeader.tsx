"use client";

import { usePathname } from "next/navigation";
import { LogoutButton } from "@/components/LogoutButton";

function isFocusedWorkoutRun(pathname: string) {
  return /^\/workout\/[^/]+\/run$/.test(pathname);
}

export function ProtectedHeader() {
  const pathname = usePathname();

  if (isFocusedWorkoutRun(pathname)) {
    return null;
  }

  return (
    <header className="mb-3 flex items-center justify-end">
      <LogoutButton className="btn-ghost px-3 py-2 text-sm" />
    </header>
  );
}
