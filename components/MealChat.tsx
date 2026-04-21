"use client";

import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/Card";
import type { MealChatRecipe, MealChatResponse } from "@/app/api/nutrition/meal-chat/route";
import type { RecipeAdjustResponse } from "@/app/api/nutrition/recipe-adjust/route";

type Message = { role: "user" | "assistant"; content: string };

const INITIAL_MESSAGE: Message = {
  role: "assistant",
  content:
    "Hey! What are you thinking for meal prep this week? Tell me what you're in the mood for and roughly what you have to work with.",
};

type MealChatProps = {
  pantryItems: string[];
  nutritionGoal?: string | null;
};

export function MealChat({ pantryItems, nutritionGoal }: MealChatProps) {
  const [messages, setMessages] = useState<Message[]>([INITIAL_MESSAGE]);
  const [recipe, setRecipe] = useState<MealChatRecipe | null>(null);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatError, setChatError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const chatInputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, chatLoading]);

  async function send() {
    const text = chatInput.trim();
    if (!text || chatLoading) return;

    const userMsg: Message = { role: "user", content: text };
    const next = [...messages, userMsg];
    setMessages(next);
    setChatInput("");
    setChatLoading(true);
    setChatError(null);

    try {
      const res = await fetch("/api/nutrition/meal-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: next.slice(-10),
          pantryItems,
          nutritionGoal: nutritionGoal ?? null,
        }),
      });

      if (!res.ok) throw new Error("Request failed");

      const data = (await res.json()) as MealChatResponse;
      setMessages((prev) => [...prev, { role: "assistant", content: data.reply }]);
      if (data.done && data.recipe) {
        setRecipe(data.recipe);
      }
    } catch {
      setChatError("Something went wrong. Try again.");
    } finally {
      setChatLoading(false);
    }
  }

  function handleChatKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  }

  function reset() {
    setMessages([INITIAL_MESSAGE]);
    setRecipe(null);
    setChatInput("");
    setChatError(null);
    setTimeout(() => chatInputRef.current?.focus(), 50);
  }

  return (
    <div className="space-y-4">
      {/* ── Chat card ── */}
      <Card
        title="Meal helper"
        subtitle="Chat with the AI coach — it'll ask a couple of questions then build your meal prep recipe."
      >
        <div className="max-h-104 space-y-3 overflow-y-auto pb-1">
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

          {chatLoading ? (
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

        {recipe ? (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
            <p className="text-sm font-semibold text-emerald-700">Recipe ready — see below</p>
            <button type="button" onClick={reset} className="btn-secondary px-4 py-2 text-sm">
              New recipe
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-2">
            <div className="flex gap-2">
              <textarea
                ref={chatInputRef}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={handleChatKeyDown}
                rows={2}
                className="min-w-0 flex-1 resize-none px-3 py-3 text-sm"
                placeholder="Type your reply… (Enter to send, Shift+Enter for new line)"
                disabled={chatLoading}
              />
              <button
                type="button"
                onClick={() => void send()}
                disabled={chatLoading || !chatInput.trim()}
                className="btn-primary shrink-0 self-end px-5 py-3 text-sm"
              >
                Send
              </button>
            </div>
            {chatError ? <p className="text-xs text-rose-700">{chatError}</p> : null}
            <button
              type="button"
              onClick={reset}
              className="text-xs text-muted transition-colors hover:text-soft"
            >
              Start over
            </button>
          </div>
        )}
      </Card>

      {/* ── Recipe card ── */}
      {recipe ? <RecipeCard recipe={recipe} onRecipeChange={setRecipe} /> : null}
    </div>
  );
}

// ── Recipe display + adjustment ──────────────────────────────────────────────

function RecipeCard({
  recipe,
  onRecipeChange,
}: {
  recipe: MealChatRecipe;
  onRecipeChange: (r: MealChatRecipe) => void;
}) {
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustInput, setAdjustInput] = useState("");
  const [adjustLoading, setAdjustLoading] = useState(false);
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [lastSummary, setLastSummary] = useState<string | null>(null);

  async function applyAdjustment() {
    const instruction = adjustInput.trim();
    if (!instruction || adjustLoading) return;

    setAdjustLoading(true);
    setAdjustError(null);
    setLastSummary(null);

    try {
      const res = await fetch("/api/nutrition/recipe-adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instruction, recipe }),
      });

      if (!res.ok) {
        const payload = (await res.json()) as { error?: string };
        throw new Error(payload.error ?? "Failed to adjust.");
      }

      const data = (await res.json()) as RecipeAdjustResponse;
      onRecipeChange(data.recipe);
      setLastSummary(data.summary);
      setAdjustInput("");
      setAdjustOpen(false);
    } catch (err) {
      setAdjustError(err instanceof Error ? err.message : "Failed to adjust recipe.");
    } finally {
      setAdjustLoading(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void applyAdjustment();
    }
  }

  return (
    <Card title={recipe.title} subtitle={recipe.summary}>
      <div className="space-y-4">
        {/* Meta */}
        <div className="flex flex-wrap gap-2">
          <span className="chip">{recipe.estimatedMinutes} min</span>
          <span className="chip">{recipe.servings} servings</span>
          <span className="chip chip-accent">{recipe.mealType}</span>
        </div>

        {/* Last adjustment feedback */}
        {lastSummary ? (
          <p className="text-xs text-emerald-700">{lastSummary}</p>
        ) : null}

        {/* Storage */}
        {recipe.storageNote ? (
          <div className="callout-success text-sm">{recipe.storageNote}</div>
        ) : null}

        <div className="grid gap-3 lg:grid-cols-2">
          {/* Ingredients */}
          <div className="surface-row p-4">
            <p className="section-kicker">Ingredients</p>
            <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-6 text-soft">
              {recipe.ingredients.map((ing, i) => (
                <li key={i}>{ing}</li>
              ))}
            </ul>
          </div>

          {/* Tips */}
          {recipe.tips.length > 0 ? (
            <div className="surface-row p-4">
              <p className="section-kicker">Tips</p>
              <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm leading-6 text-soft">
                {recipe.tips.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        {/* Steps */}
        <div className="surface-row p-4">
          <p className="section-kicker">Step-by-step guide</p>
          <div className="mt-3 space-y-3">
            {recipe.method.map((step, i) => (
              <div key={i} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted">
                  Step {i + 1}
                </p>
                <p className="mt-2 text-sm leading-6 text-soft">{step}</p>
              </div>
            ))}
          </div>
        </div>

        {/* ── Adjust panel ── */}
        <div className="rounded-xl border border-slate-200 p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-main">Adjust recipe</p>
              <p className="mt-0.5 text-xs text-muted">
                Tell the AI what to change. Your saved coaching preferences are applied automatically.
              </p>
            </div>
            {!adjustOpen && !adjustLoading ? (
              <button
                type="button"
                onClick={() => { setAdjustOpen(true); setAdjustError(null); }}
                className="btn-secondary shrink-0 px-4 py-2 text-sm"
              >
                Adjust
              </button>
            ) : null}
          </div>

          {adjustOpen && !adjustLoading ? (
            <div className="mt-3 space-y-2">
              <textarea
                value={adjustInput}
                onChange={(e) => setAdjustInput(e.target.value)}
                onKeyDown={handleKeyDown}
                rows={2}
                autoFocus
                className="w-full resize-none px-3 py-3 text-sm"
                placeholder='e.g. "Make it spicier", "swap chicken for beef", "add more veggies", "fewer carbs"'
                maxLength={600}
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void applyAdjustment()}
                  disabled={!adjustInput.trim()}
                  className="btn-primary flex-1 px-4 py-2.5 text-sm"
                >
                  Apply
                </button>
                <button
                  type="button"
                  onClick={() => { setAdjustOpen(false); setAdjustInput(""); setAdjustError(null); }}
                  className="btn-secondary px-4 py-2.5 text-sm"
                >
                  Cancel
                </button>
              </div>
              {adjustError ? <p className="text-xs text-rose-700">{adjustError}</p> : null}
            </div>
          ) : null}

          {adjustLoading ? (
            <div className="mt-3 flex items-center gap-3 text-sm text-muted">
              <span className="flex items-center gap-1 text-base leading-none">
                <span className="animate-bounce" style={{ animationDelay: "0ms" }}>·</span>
                <span className="animate-bounce" style={{ animationDelay: "140ms" }}>·</span>
                <span className="animate-bounce" style={{ animationDelay: "280ms" }}>·</span>
              </span>
              Adjusting recipe…
            </div>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
