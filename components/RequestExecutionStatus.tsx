import { cn } from "@/lib/utils";
import type { ExecutionStatusSummary } from "@/lib/agents/execution";

type RequestExecutionStatusProps = {
  summary: ExecutionStatusSummary;
  className?: string;
};

export function RequestExecutionStatus({ summary, className }: RequestExecutionStatusProps) {
  const toneClasses =
    summary.tone === "ai"
      ? {
          shell: "border-cyan-400/20 bg-cyan-400/10 text-cyan-50",
          badge: "border-cyan-300/25 bg-cyan-300/14 text-cyan-100",
        }
      : summary.tone === "fallback"
        ? {
            shell: "border-amber-400/20 bg-amber-400/10 text-amber-50",
            badge: "border-amber-300/25 bg-amber-300/14 text-amber-100",
          }
        : {
            shell: "border-slate-200/10 bg-slate-200/6 text-slate-100",
            badge: "border-slate-200/10 bg-slate-200/8 text-slate-100",
          };

  return (
    <div className={cn("rounded-2xl border p-4", toneClasses.shell, className)}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="section-kicker">Result status</p>
          <p className="text-base font-semibold text-main md:text-lg">{summary.title}</p>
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
      <p className="mt-2 text-sm leading-6 text-soft md:text-base md:leading-7">{summary.detail}</p>
      {summary.lines && summary.lines.length > 0 ? (
        <div className="mt-3 space-y-1.5 text-xs leading-5 text-muted md:text-sm md:leading-6">
          {summary.lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
