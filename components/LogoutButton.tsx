"use client";

import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

type LogoutButtonProps = {
  className?: string;
  label?: string;
};

export function LogoutButton({ className, label = "Log out" }: LogoutButtonProps) {
  const router = useRouter();

  return (
    <button
      type="button"
      className={cn("btn-secondary px-3 py-2", className)}
      onClick={async () => {
        await fetch("/api/auth/logout", { method: "POST" });
        router.push("/auth");
        router.refresh();
      }}
    >
      {label}
    </button>
  );
}
