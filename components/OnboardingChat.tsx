"use client";

import { useEffect, useRef, useState } from "react";
import type { GoalChatResponse } from "@/app/api/onboarding/goal-chat/route";

type Message = { role: "user" | "assistant"; content: string };

const INITIAL_MESSAGE: Message = {
  role: "assistant",
  content:
    "Hey! Let's build your workout plan. No jargon, no judgment — this works for everyone from total beginners to experienced athletes. To start: what kind of exercise are you looking to do? Gym, running, yoga, home workouts, cycling — or maybe a mix?",
};

const WEEK_OPTIONS = [1, 4, 6, 8, 12, 16] as const;

type OnboardingChatProps = {
  submitAction: (formData: FormData) => Promise<void>;
};

export function OnboardingChat({ submitAction }: OnboardingChatProps) {
  const [messages, setMessages] = useState<Message[]>([INITIAL_MESSAGE]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rawText, setRawText] = useState<string | null>(null);
  const [durationWeeks, setDurationWeeks] = useState<number>(8);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const isDone = rawText !== null;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  async function send() {
    const text = input.trim();
    if (!text || loading || isDone) return;

    const userMsg: Message = { role: "user", content: text };
    const next = [...messages, userMsg];
    setMessages(next);
    setInput("");
    setLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/onboarding/goal-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next.slice(-12) }),
      });

      if (!res.ok) throw new Error("Request failed");

      const data = (await res.json()) as GoalChatResponse;
      setMessages((prev) => [...prev, { role: "assistant", content: data.reply }]);

      if (data.done) {
        setRawText(data.rawText);
      }
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setLoading(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  }

  function reset() {
    setMessages([INITIAL_MESSAGE]);
    setInput("");
    setError(null);
    setRawText(null);
    setDurationWeeks(8);
    setTimeout(() => inputRef.current?.focus(), 50);
  }

  return (
    <div className="space-y-4">
      {/* ── Conversation ── */}
      <div className="max-h-96 space-y-3 overflow-y-auto pb-1">
        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-6 ${
                msg.role === "user"
                  ? "bg-teal-600 text-white"
                  : "border border-slate-200 bg-slate-50 text-main"
              }`}
            >
              {msg.content}
            </div>
          </div>
        ))}

        {loading ? (
          <div className="flex justify-start">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 px-5 py-4">
              <span className="flex items-center gap-1 text-xl leading-none text-muted">
                <span className="animate-bounce" style={{ animationDelay: "0ms" }}>·</span>
                <span className="animate-bounce" style={{ animationDelay: "140ms" }}>·</span>
                <span className="animate-bounce" style={{ animationDelay: "280ms" }}>·</span>
              </span>
            </div>
          </div>
        ) : null}

        <div ref={bottomRef} />
      </div>

      {/* ── Input or done state ── */}
      {isDone ? (
        <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm font-semibold text-emerald-700">
            Got everything I need — ready to build your plan.
          </p>

          {/* Week picker */}
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-emerald-700">
              How many weeks?
            </p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {WEEK_OPTIONS.map((weeks) => (
                <button
                  key={weeks}
                  type="button"
                  onClick={() => setDurationWeeks(weeks)}
                  className={`rounded-lg border px-2 py-2.5 text-sm font-semibold transition-colors ${
                    durationWeeks === weeks
                      ? "border-teal-600 bg-teal-600 text-white"
                      : "border-slate-200 bg-white text-slate-600 hover:border-teal-400"
                  }`}
                >
                  {weeks === 1 ? "1 week" : `${weeks} wks`}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-xs text-emerald-600">
              Multi-week programs progress the load automatically each week.
            </p>
          </div>

          <form
            action={submitAction}
            className="flex flex-wrap items-center gap-3"
          >
            <input type="hidden" name="goalText" value={rawText} />
            <input type="hidden" name="durationWeeks" value={durationWeeks} />
            <button type="submit" className="btn-primary px-5 py-3 text-base">
              Generate my plan
            </button>
            <button
              type="button"
              onClick={reset}
              className="text-sm text-emerald-700 underline underline-offset-2 hover:text-emerald-900"
            >
              Start over
            </button>
          </form>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex gap-2">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              rows={2}
              className="min-w-0 flex-1 resize-none px-3 py-3 text-sm"
              placeholder="Type your reply… (Enter to send, Shift+Enter for new line)"
              disabled={loading}
              autoFocus
            />
            <button
              type="button"
              onClick={() => void send()}
              disabled={loading || !input.trim()}
              className="btn-primary shrink-0 self-end px-5 py-3 text-sm"
            >
              Send
            </button>
          </div>
          {error ? <p className="text-xs text-rose-700">{error}</p> : null}
          <p className="text-xs text-muted">
            Tell me anything — fitness level, injuries, time, goals. The more you share the better the plan.
          </p>
        </div>
      )}
    </div>
  );
}
