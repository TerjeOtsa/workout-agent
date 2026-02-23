"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/onboarding", label: "Onboarding" },
  { href: "/calendar", label: "Calendar" },
  { href: "/progress", label: "Progress" },
  { href: "/nutrition", label: "Nutrition" },
  { href: "/health-docs", label: "Health Notes" },
  { href: "/settings", label: "User Profile" },
];

type SidebarNavProps = {
  showAdmin?: boolean;
};

export function SidebarNav({ showAdmin = false }: SidebarNavProps) {
  const pathname = usePathname();
  const navItems = showAdmin ? [...NAV_ITEMS, { href: "/admin", label: "Admin" }] : NAV_ITEMS;

  return (
    <aside className="border-r border-[color:var(--deep-border)] bg-[color:var(--deep-panel)] px-4 py-6 backdrop-blur-xl">
      <h1 className="text-lg font-semibold tracking-tight text-slate-100">Overload Coach</h1>
      <p className="mt-1 text-xs text-slate-400">Training, nutrition, and safety</p>
      <nav className="mt-6 space-y-1">
        {navItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            prefetch={false}
            className={cn(
              "block rounded-md px-3 py-2 text-sm font-medium transition-colors",
              pathname === item.href
                ? "bg-teal-500 text-slate-950"
                : "text-slate-300 hover:bg-slate-800/70 hover:text-slate-100",
            )}
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </aside>
  );
}
