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
          shell: "border-teal-200 bg-teal-50 text-teal-700",
          badge: "border-teal-300 bg-teal-100 text-teal-700",
        }
      : summary.tone === "fallback"
        ? {
            shell: "border-amber-200 bg-amber-50 text-amber-700",
            badge: "border-amber-300 bg-amber-100 text-amber-700",
          }
        : {
            shell: "border-slate-200 bg-slate-50 text-slate-600",
            badge: "border-slate-200 bg-slate-100 text-slate-600",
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
