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
          compact: "border-cyan-400/30 bg-cyan-400/12 text-cyan-100",
          dot: "bg-cyan-300",
          full: "border-cyan-400/20 bg-cyan-400/10 text-cyan-50",
          badge: "border-cyan-300/25 bg-cyan-300/14 text-cyan-100",
        }
      : {
          compact: "border-amber-400/30 bg-amber-400/12 text-amber-100",
          dot: "bg-amber-300",
          full: "border-amber-400/20 bg-amber-400/10 text-amber-50",
          badge: "border-amber-300/25 bg-amber-300/14 text-amber-100",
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
