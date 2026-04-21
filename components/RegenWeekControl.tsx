"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { TaskProgress, WEEK_BUILD_PROGRESS_STEPS } from "@/components/FormActionStatus";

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
        className="btn-primary px-4 py-2.5"
      >
        {pending ? "Regenerating..." : hasExistingWeek ? "Regenerate Week" : "Generate Week"}
      </button>
      <p className="text-xs text-muted">
        {remaining <= 0 ? `Daily limit reached (${used}/${limit}).` : `${remaining} of ${limit} regenerations left today.`}
      </p>
      {message ? <p className="text-xs text-emerald-700">{message}</p> : null}
      {error ? <p className="text-xs text-rose-700">{error}</p> : null}
      <TaskProgress
        active={pending}
        title={hasExistingWeek ? "Rebuilding your week" : "Building your week"}
        steps={WEEK_BUILD_PROGRESS_STEPS}
      />

      {showConfirm ? (
        <div className="dialog-backdrop">
          <div className="dialog-panel">
            <h3 className="text-base font-semibold text-main">Recreate week plan?</h3>
            <p className="mt-2 text-sm leading-6 text-soft">
              A week already exists in your calendar. Regenerating will recreate this week from today and may overwrite
              tuned session plans.
            </p>
            <label className="mt-3 flex items-center gap-2 text-sm text-soft">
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
                className="btn-secondary px-3 py-2"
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
                className="btn-secondary px-3 py-2"
              >
                Do Not Show Again Today
              </button>
              <button
                type="button"
                onClick={() => void runRegeneration(dontShowAgainChecked)}
                disabled={pending}
                className="btn-positive px-3 py-2"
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
