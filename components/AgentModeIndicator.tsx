import { cn } from "@/lib/utils";
import type { AgentExecutionModeSummary } from "@/lib/agents/mode";

type AgentModeIndicatorProps = {
  summary: AgentExecutionModeSummary;
  compact?: boolean;
  className?: string;
};

export function AgentModeIndicator({ summary, compact = false, className }: AgentModeIndicatorProps) {
  const toneClasses =
    summary.tone === "ai"
      ? {
          compact: "border-teal-200 bg-teal-50 text-teal-700",
          dot: "bg-teal-500",
          full: "border-teal-200 bg-teal-50 text-teal-700",
          badge: "border-teal-300 bg-teal-100 text-teal-700",
        }
      : {
          compact: "border-amber-200 bg-amber-50 text-amber-700",
          dot: "bg-amber-400",
          full: "border-amber-200 bg-amber-50 text-amber-700",
          badge: "border-amber-300 bg-amber-100 text-amber-700",
        };

  if (compact) {
    return (
      <div
        className={cn(
          "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium",
          toneClasses.compact,
          className,
        )}
      >
        <span className={cn("h-2 w-2 rounded-full", toneClasses.dot)} />
        <span>{summary.badgeLabel}</span>
      </div>
    );
  }

  return (
    <div className={cn("rounded-2xl border p-3", toneClasses.full, className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="section-kicker">Planning mode</p>
          <p className="mt-1 text-sm font-semibold text-main">{summary.title}</p>
        </div>
        <span
          className={cn(
            "rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide",
            toneClasses.badge,
          )}
        >
          {summary.badgeLabel}
        </span>
      </div>
      <p className="mt-2 text-sm leading-6 text-soft">{summary.description}</p>
      {summary.expectation ? <p className="mt-2 text-xs leading-5 text-muted">{summary.expectation}</p> : null}
    </div>
  );
}
