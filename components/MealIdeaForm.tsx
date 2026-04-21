"use client";

import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { TaskProgress } from "@/components/FormActionStatus";
import type { TaskProgressStep } from "@/components/FormActionStatus";

const RECIPE_STEPS: TaskProgressStep[] = [
  { label: "Reading your request", target: 20, durationMs: 600 },
  { label: "Checking your pantry", target: 45, durationMs: 1200 },
  { label: "Building recipe", target: 78, durationMs: 4000 },
  { label: "Finalising steps", target: 94, durationMs: 2500 },
  { label: "Almost done", target: 99, durationMs: 14000 },
];

const PRESETS = [
  "Make me a fast high-protein lunch from what I have",
  "I want a cheap egg and oat breakfast",
  "Give me a simple chicken pasta dinner",
  "Make me a portable snack with my groceries",
];

type MealIdeaFormProps = {
  defaultValue?: string;
};

export function MealIdeaForm({ defaultValue = "" }: MealIdeaFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function navigate(idea: string) {
    const url = idea.trim()
      ? `/nutrition?tab=meal&idea=${encodeURIComponent(idea.trim())}`
      : "/nutrition?tab=meal";
    startTransition(() => {
      router.push(url);
    });
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate(textareaRef.current?.value ?? "");
  }

  return (
    <div className="space-y-3">
      <form onSubmit={handleSubmit} className="space-y-3">
        <label className="block">
          <span className="mb-2 block text-base font-semibold text-main">What do you want to make?</span>
          <textarea
            ref={textareaRef}
            name="idea"
            defaultValue={defaultValue}
            rows={4}
            placeholder='Example: "Make me a simple high-protein chicken rice bowl from what I have."'
            className="w-full px-4 py-4 text-base leading-7"
            disabled={isPending}
          />
        </label>
        <p className="text-base leading-7 text-soft">
          Ask for a dish, a meal type, or a style. Change the prompt to get a different recipe.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={isPending} className="btn-primary">
            {isPending ? "Creating…" : "Create recipe"}
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => navigate("")}
            className="btn-secondary"
          >
            Reset
          </button>
        </div>
      </form>

      <TaskProgress active={isPending} title="Creating your recipe" steps={RECIPE_STEPS} />

      {!isPending ? (
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                if (textareaRef.current) textareaRef.current.value = preset;
                navigate(preset);
              }}
              className="chip hover:bg-slate-100"
              disabled={isPending}
            >
              {preset}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
