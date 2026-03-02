import type { PropsWithChildren } from "react";
import { cn } from "@/lib/utils";

type CardProps = PropsWithChildren<{
  className?: string;
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  titleClassName?: string;
  subtitleClassName?: string;
}>;

export function Card({ children, className, title, subtitle, actions, titleClassName, subtitleClassName }: CardProps) {
  return (
    <section className={cn("app-card p-4 md:p-5", className)}>
      {title || subtitle || actions ? (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            {title ? <h2 className={cn("text-base font-semibold tracking-tight text-main", titleClassName)}>{title}</h2> : null}
            {subtitle ? (
              <p className={cn("mt-1 max-w-3xl text-sm leading-6 text-muted", subtitleClassName)}>{subtitle}</p>
            ) : null}
          </div>
          {actions ? <div className="shrink-0">{actions}</div> : null}
        </div>
      ) : null}
      <div className={title || subtitle || actions ? "mt-4" : ""}>{children}</div>
    </section>
  );
}
