import type { PropsWithChildren } from "react";
import { cn } from "@/lib/utils";

type CardProps = PropsWithChildren<{
  className?: string;
  title?: string;
  subtitle?: string;
}>;

export function Card({ children, className, title, subtitle }: CardProps) {
  return (
    <section
      className={cn(
        "rounded-xl border border-slate-200/80 bg-[color:var(--surface)] p-4 text-slate-900 shadow-[0_12px_40px_rgba(2,6,23,0.28)] backdrop-blur-sm",
        className,
      )}
    >
      {title ? <h2 className="text-base font-semibold text-slate-900">{title}</h2> : null}
      {subtitle ? <p className="mt-1 text-sm text-slate-600">{subtitle}</p> : null}
      <div className={title || subtitle ? "mt-3" : ""}>{children}</div>
    </section>
  );
}
