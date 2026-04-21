"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type InlineInfoTipProps = {
  title?: string;
  children: ReactNode;
  className?: string;
  panelClassName?: string;
};

export function InlineInfoTip({ title, children, className, panelClassName }: InlineInfoTipProps) {
  return (
    <details className={cn("group relative inline-block", className)}>
      <summary className="flex h-6 w-6 cursor-pointer list-none items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-xs font-semibold text-main transition-colors hover:bg-slate-200 [&::-webkit-details-marker]:hidden">
        ?
      </summary>
      <div
        className={cn(
          "absolute right-0 z-30 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-[color:var(--deep-border)] bg-[color:var(--deep-panel)] p-3 text-sm leading-6 text-soft shadow-[0_18px_36px_rgba(2,6,23,0.45)] backdrop-blur-xl",
          panelClassName,
        )}
      >
        {title ? <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{title}</p> : null}
        <div className="space-y-2">{children}</div>
      </div>
    </details>
  );
}
