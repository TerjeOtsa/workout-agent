"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";

const PRIMARY_NAV_ITEMS = [
  { href: "/onboarding", label: "Workout Planner" },
  { href: "/calendar",   label: "Calendar" },
  { href: "/progress",   label: "Progress" },
  { href: "/nutrition",  label: "Nutrition" },
] as const;

const SECONDARY_NAV_ITEMS = [
  { href: "/health-docs", label: "Health Notes" },
  { href: "/settings",    label: "User Profile" },
] as const;

/* ── inline SVG icons keyed by route ── */

function NavIcon({ href }: { href: string }) {
  const props = {
    width: 15,
    height: 15,
    viewBox: "0 0 24 24",
    fill: "none" as const,
    stroke: "currentColor" as const,
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  if (href === "/onboarding") {
    return (
      <svg {...props}>
        <path d="M6 5v14M18 5v14" />
        <path d="M3 8h6M15 8h6M3 16h6M15 16h6" />
        <line x1="9" y1="12" x2="15" y2="12" strokeWidth={3} />
      </svg>
    );
  }
  if (href === "/calendar") {
    return (
      <svg {...props}>
        <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
        <line x1="16" y1="2" x2="16" y2="6" />
        <line x1="8"  y1="2" x2="8"  y2="6" />
        <line x1="3"  y1="10" x2="21" y2="10" />
      </svg>
    );
  }
  if (href === "/progress") {
    return (
      <svg {...props}>
        <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
        <polyline points="16 7 22 7 22 13" />
      </svg>
    );
  }
  if (href === "/nutrition") {
    return (
      <svg {...props}>
        <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
      </svg>
    );
  }
  if (href === "/health-docs") {
    return (
      <svg {...props}>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" y1="13" x2="8" y2="13" />
        <line x1="16" y1="17" x2="8" y2="17" />
      </svg>
    );
  }
  if (href === "/settings") {
    return (
      <svg {...props}>
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </svg>
    );
  }
  if (href === "/admin") {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </svg>
    );
  }
  return null;
}

type SidebarNavProps = { showAdmin?: boolean };

export function SidebarNav({ showAdmin = false }: SidebarNavProps) {
  const pathname = usePathname();

  const secondaryItems = useMemo(
    () =>
      showAdmin
        ? [...SECONDARY_NAV_ITEMS, { href: "/admin", label: "Admin" }]
        : [...SECONDARY_NAV_ITEMS],
    [showAdmin],
  );

  const isSecondaryRoute = secondaryItems.some((item) => pathname === item.href);
  const [showSecondary, setShowSecondary] = useState(isSecondaryRoute);

  useEffect(() => {
    if (isSecondaryRoute) setShowSecondary(true);
  }, [isSecondaryRoute]);

  function renderLink(item: { href: string; label: string }) {
    const isActive = pathname === item.href;
    return (
      <Link
        key={item.href}
        href={item.href}
        prefetch={false}
        className={cn(
          // base — hardcoded dark-sidebar palette (not CSS vars, which are now light)
          "flex min-w-0 items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium leading-tight transition-colors",
          "justify-center text-center md:justify-start md:text-left",
          isActive
            ? "bg-teal-600 text-white"
            : "text-slate-400 hover:bg-white/8 hover:text-white",
        )}
      >
        <span className={cn("shrink-0", isActive ? "opacity-90" : "opacity-50")}>
          <NavIcon href={item.href} />
        </span>
        <span className="whitespace-normal break-words leading-tight">{item.label}</span>
      </Link>
    );
  }

  return (
    <aside className="border-b border-white/7 bg-[#111827] px-4 py-4 md:sticky md:top-0 md:h-screen md:border-b-0 md:border-r md:px-5 md:py-6">
      {/* Brand */}
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-teal-600/20 text-teal-400">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M6 5v14M18 5v14" />
            <path d="M3 8h6M15 8h6M3 16h6M15 16h6" />
            <line x1="9" y1="12" x2="15" y2="12" strokeWidth={3.5} />
          </svg>
        </div>
        <div className="min-w-0">
          <h1
            className="text-base font-bold tracking-tight text-white"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Overload Coach
          </h1>
          <p className="mt-0.5 text-[0.67rem] font-medium uppercase tracking-widest text-slate-500">
            Plan · Track · Progress
          </p>
        </div>
      </div>

      {/* Primary nav */}
      <nav className="mt-5 grid grid-cols-2 gap-1 md:mt-6 md:grid-cols-1">
        {PRIMARY_NAV_ITEMS.map((item) => renderLink(item))}
      </nav>

      {/* Divider */}
      <div className="mt-3 border-t border-white/8 pt-3">
        <button
          type="button"
          onClick={() => setShowSecondary((c) => !c)}
          className={cn(
            "flex w-full items-center justify-between rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
            showSecondary || isSecondaryRoute
              ? "border-teal-600/30 bg-teal-600/15 text-teal-300"
              : "border-white/10 bg-white/4 text-slate-400 hover:bg-white/8 hover:text-white",
          )}
          aria-expanded={showSecondary}
          aria-controls="secondary-nav"
        >
          <span>More</span>
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={cn("transition-transform duration-200", showSecondary ? "rotate-180" : "")}
            aria-hidden="true"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>

        {showSecondary ? (
          <div id="secondary-nav" className="mt-1.5 grid grid-cols-2 gap-1 md:grid-cols-1">
            {secondaryItems.map((item) => renderLink(item))}
          </div>
        ) : null}
      </div>
    </aside>
  );
}
