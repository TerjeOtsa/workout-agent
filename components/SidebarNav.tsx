"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";

const PRIMARY_NAV_ITEMS = [
  { href: "/onboarding", label: "Workout Planner" },
  { href: "/calendar", label: "Calendar" },
  { href: "/progress", label: "Progress" },
  { href: "/nutrition", label: "Nutrition" },
] as const;

const SECONDARY_NAV_ITEMS = [
  { href: "/health-docs", label: "Health Notes" },
  { href: "/settings", label: "User Profile" },
] as const;

type SidebarNavProps = {
  showAdmin?: boolean;
};

export function SidebarNav({ showAdmin = false }: SidebarNavProps) {
  const pathname = usePathname();
  const secondaryItems = useMemo(
    () => (showAdmin ? [...SECONDARY_NAV_ITEMS, { href: "/admin", label: "Admin" }] : [...SECONDARY_NAV_ITEMS]),
    [showAdmin],
  );
  const isSecondaryRoute = secondaryItems.some((item) => pathname === item.href);
  const [showSecondary, setShowSecondary] = useState(isSecondaryRoute);

  useEffect(() => {
    if (isSecondaryRoute) {
      setShowSecondary(true);
    }
  }, [isSecondaryRoute]);

  function renderLink(item: { href: string; label: string }) {
    return (
      <Link
        key={item.href}
        href={item.href}
        prefetch={false}
        className={cn(
          "flex min-w-0 items-center justify-center rounded-xl px-3 py-2 text-center text-sm font-medium leading-tight whitespace-normal break-words transition-colors md:block md:text-left",
          pathname === item.href
            ? "bg-teal-400/90 text-slate-950 shadow-[0_10px_24px_rgba(45,212,191,0.24)]"
            : "text-soft hover:bg-white/8 hover:text-main",
        )}
      >
        {item.label}
      </Link>
    );
  }

  return (
    <aside className="border-b border-[color:var(--deep-border)] bg-[color:var(--deep-panel)] px-4 py-4 backdrop-blur-xl md:sticky md:top-0 md:h-screen md:border-b-0 md:border-r md:px-5 md:py-6">
      <div className="flex items-center justify-between gap-3 md:block">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-main">Overload Coach</h1>
          <p className="mt-1 text-xs text-muted">Plan your week</p>
        </div>
      </div>
      <nav className="mt-4 grid grid-cols-2 gap-2 md:mt-6 md:grid-cols-1 md:gap-1">
        {PRIMARY_NAV_ITEMS.map((item) => renderLink(item))}
      </nav>

      <div className="mt-3 border-t border-white/8 pt-3">
        <button
          type="button"
          onClick={() => setShowSecondary((current) => !current)}
          className={cn(
            "flex w-full items-center justify-between rounded-xl border px-3 py-2 text-sm font-medium transition-colors",
            showSecondary || isSecondaryRoute
              ? "border-teal-300/25 bg-teal-300/10 text-teal-100"
              : "border-white/10 bg-white/4 text-soft hover:bg-white/8 hover:text-main",
          )}
          aria-expanded={showSecondary}
          aria-controls="secondary-nav"
        >
          <span>More</span>
          <span className="text-xs">{showSecondary ? "Hide" : "Show"}</span>
        </button>

        {showSecondary ? (
          <div id="secondary-nav" className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-1 md:gap-1">
            {secondaryItems.map((item) => renderLink(item))}
          </div>
        ) : null}
      </div>
    </aside>
  );
}
