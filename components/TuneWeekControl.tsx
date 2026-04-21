"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { TaskProgress } from "@/components/FormActionStatus";

type TuneWeekControlProps = {
  weekId: string;
};

type TuneApiResponse = {
  ok?: boolean;
  updated?: number;
  summary?: string;
  error?: string;
};

const TUNE_STEPS = [
  { label: "Reading instruction", target: 20, durationMs: 800 },
  { label: "Reviewing sessions", target: 50, durationMs: 2000 },
  { label: "Adjusting exercises", target: 82, durationMs: 4000 },
  { label: "Saving changes", target: 96, durationMs: 1200 },
  { label: "Almost done", target: 99, durationMs: 10000 },
];

export function TuneWeekControl({ weekId }: TuneWeekControlProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const instruction = textareaRef.current?.value.trim() ?? "";
    if (!instruction || pending) return;

    setPending(true);
    setMessage(null);
    setError(null);

    try {
      const response = await fetch("/api/calendar/tune-week", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekId, instruction }),
      });
      const payload = (await response.json()) as TuneApiResponse;

      if (!response.ok) {
        setError(payload.error ?? "Failed to tune week.");
        return;
      }

      setMessage(
        payload.updated === 0
          ? "No unstarted sessions to adjust."
          : `Updated ${payload.updated} session${payload.updated === 1 ? "" : "s"}. ${
              payload.summary ?? ""
            }`.trim(),
      );
      if (textareaRef.current) textareaRef.current.value = "";
      setOpen(false);
      router.refresh();
    } catch {
      setError("Failed to tune week.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-2">
      {!open && !pending ? (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            setMessage(null);
            setError(null);
          }}
          className="btn-secondary px-4 py-2.5"
        >
          Adjust week
        </button>
      ) : null}

      {open && !pending ? (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2">
          <textarea
            ref={textareaRef}
            rows={3}
            className="w-full px-3 py-3 text-sm"
            placeholder='e.g. "More leg work, less chest. Swap bench press for incline dumbbell."'
            required
            maxLength={600}
            autoFocus
          />
          <div className="flex gap-2">
            <button type="submit" className="btn-primary flex-1 px-4 py-2.5 text-sm">
              Apply to week
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="btn-secondary px-4 py-2.5 text-sm"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      <TaskProgress active={pending} title="Adjusting sessions" steps={TUNE_STEPS} />

      {message && !pending ? <p className="text-xs text-emerald-700">{message}</p> : null}
      {error && !pending ? <p className="text-xs text-rose-700">{error}</p> : null}
    </div>
  );
}
