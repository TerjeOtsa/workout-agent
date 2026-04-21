"use client";

import { useEffect, useMemo, useState } from "react";
import { useFormStatus } from "react-dom";
import { cn } from "@/lib/utils";

export type TaskProgressStep = {
  label: string;
  target: number;
  durationMs: number;
};

export const WEEK_BUILD_PROGRESS_STEPS: TaskProgressStep[] = [
  { label: "Reading your note", target: 18, durationMs: 1400 },
  { label: "Laying out the week", target: 42, durationMs: 2600 },
  { label: "Designing sessions", target: 72, durationMs: 4200 },
  { label: "Checking safety", target: 88, durationMs: 2200 },
  { label: "Saving your plan", target: 94, durationMs: 1400 },
  { label: "Almost done", target: 99, durationMs: 22000 },
];

type TaskProgressProps = {
  active: boolean;
  title: string;
  steps: TaskProgressStep[];
  className?: string;
};

export function TaskProgress({ active, title, steps, className }: TaskProgressProps) {
  const [progress, setProgress] = useState(0);
  const [stepIndex, setStepIndex] = useState(0);

  const timeline = useMemo(() => {
    let elapsed = 0;
    return steps.map((step, index) => {
      const from = index === 0 ? 6 : steps[index - 1]!.target;
      const item = {
        ...step,
        from,
        startMs: elapsed,
        endMs: elapsed + step.durationMs,
      };
      elapsed = item.endMs;
      return item;
    });
  }, [steps]);

  useEffect(() => {
    if (!active) {
      setProgress(0);
      setStepIndex(0);
      return;
    }

    const startedAt = Date.now();
    const tick = () => {
      const elapsed = Date.now() - startedAt;
      const currentStep = timeline.find((step) => elapsed < step.endMs) ?? timeline[timeline.length - 1];
      if (!currentStep) {
        return;
      }

      const localDuration = Math.max(1, currentStep.endMs - currentStep.startMs);
      const localElapsed = Math.max(0, Math.min(localDuration, elapsed - currentStep.startMs));
      const localProgress = localElapsed / localDuration;
      const nextProgress =
        currentStep === timeline[timeline.length - 1] && elapsed >= currentStep.endMs
          ? currentStep.target
          : Math.round(currentStep.from + (currentStep.target - currentStep.from) * localProgress);

      setStepIndex(timeline.indexOf(currentStep));
      setProgress(Math.max(6, Math.min(99, nextProgress)));
    };

    tick();
    const timer = window.setInterval(tick, 120);
    return () => window.clearInterval(timer);
  }, [active, timeline]);

  if (!active) {
    return null;
  }

  const currentStep = steps[Math.min(stepIndex, steps.length - 1)];

  return (
    <div className={cn("rounded-xl border border-teal-200 bg-teal-50 p-4", className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="section-kicker text-[0.72rem]">In progress</p>
          <p className="mt-1 text-sm font-semibold text-main md:text-base">{title}</p>
        </div>
        <span className={cn("chip chip-accent", progress >= 99 && "animate-pulse")}>{progress}%</span>
      </div>

      <div
        className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-200"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
        aria-label={title}
      >
        <div
          className="h-full rounded-full bg-teal-600 transition-[width] duration-300 ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs md:text-sm">
        {steps.map((step, index) => (
          <span
            key={step.label}
            className={cn(
              "rounded-full border px-2.5 py-1 transition-colors",
              index === stepIndex
                ? "border-teal-300 bg-teal-100 text-teal-700"
                : index < stepIndex
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-slate-200 bg-white text-slate-400",
            )}
          >
            {step.label}
          </span>
        ))}
      </div>

      {currentStep ? (
        <p className="mt-3 text-sm leading-6 text-teal-700">
          {currentStep.label}
          {progress >= 94 ? (
            <span className="ml-1 inline-flex gap-0.5">
              <span className="animate-bounce" style={{ animationDelay: "0ms" }}>.</span>
              <span className="animate-bounce" style={{ animationDelay: "150ms" }}>.</span>
              <span className="animate-bounce" style={{ animationDelay: "300ms" }}>.</span>
            </span>
          ) : "..."}
        </p>
      ) : null}
    </div>
  );
}

type PendingSubmitButtonProps = {
  idleLabel: string;
  pendingLabel: string;
  className?: string;
  disabled?: boolean;
  name?: string;
  value?: string;
};

export function PendingSubmitButton({
  idleLabel,
  pendingLabel,
  className,
  disabled = false,
  name,
  value,
}: PendingSubmitButtonProps) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending || disabled}
      aria-busy={pending}
      className={cn("disabled:cursor-not-allowed disabled:opacity-60", className)}
    >
      {pending ? pendingLabel : idleLabel}
    </button>
  );
}

type FormPendingHintProps = {
  pendingMessage: string;
  idleMessage?: string;
  className?: string;
};

export function FormPendingHint({ pendingMessage, idleMessage, className }: FormPendingHintProps) {
  const { pending } = useFormStatus();

  return (
    <p aria-live="polite" className={cn("text-xs", className)}>
      {pending ? pendingMessage : idleMessage ?? ""}
    </p>
  );
}

type FormTaskProgressProps = {
  title: string;
  steps: TaskProgressStep[];
  className?: string;
};

export function FormTaskProgress({ title, steps, className }: FormTaskProgressProps) {
  const { pending } = useFormStatus();
  return <TaskProgress active={pending} title={title} steps={steps} className={className} />;
}
