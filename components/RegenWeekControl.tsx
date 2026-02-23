"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";

type RegenWeekControlProps = {
  hasExistingWeek: boolean;
  initialLimit: number;
  initialUsed: number;
  initialRemaining: number;
};

type RegenerateApiResponse = {
  ok?: boolean;
  message?: string;
  error?: string;
  usage?: {
    limit: number;
    used: number;
    remaining: number;
    dateKey: string;
  };
};

const SKIP_CONFIRMATION_KEY = "oc_regen_skip_confirm_date";

function todayKeyLocal() {
  const now = new Date();
  const yyyy = String(now.getFullYear());
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function RegenWeekControl({
  hasExistingWeek,
  initialLimit,
  initialUsed,
  initialRemaining,
}: RegenWeekControlProps) {
  const router = useRouter();
  const todayKey = useMemo(() => todayKeyLocal(), []);
  const [limit, setLimit] = useState(initialLimit);
  const [used, setUsed] = useState(initialUsed);
  const [remaining, setRemaining] = useState(initialRemaining);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [skipConfirmToday, setSkipConfirmToday] = useState(false);
  const [dontShowAgainChecked, setDontShowAgainChecked] = useState(false);

  useEffect(() => {
    const stored = window.localStorage.getItem(SKIP_CONFIRMATION_KEY);
    const shouldSkip = stored === todayKey;
    setSkipConfirmToday(shouldSkip);
    setDontShowAgainChecked(shouldSkip);
  }, [todayKey]);

  function persistSkipForToday() {
    window.localStorage.setItem(SKIP_CONFIRMATION_KEY, todayKey);
    setSkipConfirmToday(true);
    setDontShowAgainChecked(true);
  }

  function syncUsage(usage?: RegenerateApiResponse["usage"]) {
    if (!usage) {
      return;
    }
    setLimit(usage.limit);
    setUsed(usage.used);
    setRemaining(usage.remaining);
  }

  async function runRegeneration(applySkipPreference: boolean) {
    if (pending) {
      return;
    }
    if (remaining <= 0) {
      setError(`Daily regenerate limit reached (${limit}/${limit}).`);
      return;
    }

    if (applySkipPreference) {
      persistSkipForToday();
    }

    setPending(true);
    setError(null);
    setMessage(null);

    try {
      const response = await fetch("/api/calendar/regenerate", { method: "POST" });
      const payload = (await response.json()) as RegenerateApiResponse;
      syncUsage(payload.usage);

      if (!response.ok) {
        setError(payload.error ?? "Failed to regenerate week.");
        return;
      }

      setMessage(payload.message ?? "Week regenerated.");
      setShowConfirm(false);
      router.refresh();
    } catch {
      setError("Failed to regenerate week.");
    } finally {
      setPending(false);
    }
  }

  function onPrimaryClick() {
    if (pending) {
      return;
    }
    if (hasExistingWeek && !skipConfirmToday) {
      setShowConfirm(true);
      return;
    }
    void runRegeneration(false);
  }

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={onPrimaryClick}
        disabled={pending || remaining <= 0}
        className="rounded-md bg-teal-700 px-3 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-500"
      >
        {pending ? "Regenerating..." : hasExistingWeek ? "Regenerate Week" : "Generate Week"}
      </button>
      <p className="text-xs text-slate-600">
        {remaining <= 0 ? `Daily limit reached (${used}/${limit}).` : `${remaining} of ${limit} regenerations left today.`}
      </p>
      {message ? <p className="text-xs text-emerald-700">{message}</p> : null}
      {error ? <p className="text-xs text-red-700">{error}</p> : null}

      {showConfirm ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-4 text-slate-900 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">Recreate week plan?</h3>
            <p className="mt-2 text-sm text-slate-700">
              A week already exists in your calendar. Regenerating will recreate this week from today and may overwrite
              tuned session plans.
            </p>
            <label className="mt-3 flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={dontShowAgainChecked}
                onChange={(event) => setDontShowAgainChecked(event.target.checked)}
              />
              Do not show this warning again today
            </label>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowConfirm(false)}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  persistSkipForToday();
                  setShowConfirm(false);
                  setMessage("Week recreate warning disabled for today.");
                }}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700"
              >
                Do Not Show Again Today
              </button>
              <button
                type="button"
                onClick={() => void runRegeneration(dontShowAgainChecked)}
                disabled={pending}
                className="rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-emerald-500"
              >
                {pending ? "Recreating..." : "Recreate Week"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
