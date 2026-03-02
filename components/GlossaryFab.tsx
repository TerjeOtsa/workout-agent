"use client";

import { useState } from "react";

export type GlossaryEntry = {
  term: string;
  meaning: string;
  whyItMatters: string;
};

type GlossaryFabProps = {
  title?: string;
  entries: GlossaryEntry[];
};

export function GlossaryFab({ title = "Glossary", entries }: GlossaryFabProps) {
  const [open, setOpen] = useState(false);
  const [selectedTerm, setSelectedTerm] = useState<string | null>(entries[0]?.term ?? null);
  const selectedEntry = entries.find((entry) => entry.term === selectedTerm) ?? entries[0] ?? null;

  function openGlossary() {
    if (!selectedTerm && entries.length > 0) {
      setSelectedTerm(entries[0].term);
    }
    setOpen(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={openGlossary}
        className="fixed right-4 bottom-4 z-40 inline-flex h-12 w-12 items-center justify-center rounded-full border border-teal-300/30 bg-slate-950/92 text-teal-100 shadow-[0_18px_34px_rgba(2,6,23,0.5)] ring-1 ring-teal-400/20 hover:bg-slate-900"
        aria-label="Open glossary search"
      >
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      </button>
      {open ? (
        <div className="dialog-backdrop z-50">
          <div className="app-card w-full max-w-4xl p-4 md:p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <p className="section-kicker">Help</p>
                <h2 className="mt-1 text-lg font-semibold text-main">{title}</h2>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="btn-secondary px-3 py-2 text-sm">
                Close
              </button>
            </div>
            <div className="grid gap-4 md:grid-cols-[0.9fr_1.4fr]">
              <div className="panel-soft max-h-[65vh] overflow-y-auto p-2">
                <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wide text-muted">All terms</p>
                <div className="space-y-1">
                  {entries.map((entry) => (
                    <button
                      key={entry.term}
                      type="button"
                      onClick={() => setSelectedTerm(entry.term)}
                      className={`w-full rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                        selectedEntry?.term === entry.term
                          ? "bg-teal-400/16 font-semibold text-teal-100"
                          : "text-soft hover:bg-white/8"
                      }`}
                    >
                      {entry.term}
                    </button>
                  ))}
                </div>
              </div>
              <div className="panel-soft max-h-[65vh] overflow-y-auto p-4">
                {selectedEntry ? (
                  <section className="space-y-4">
                    <div>
                      <p className="section-kicker">Selected term</p>
                      <p className="mt-1 text-lg font-semibold text-main">{selectedEntry.term}</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">What it means</p>
                      <p className="mt-2 text-sm leading-6 text-soft">{selectedEntry.meaning}</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Why it matters</p>
                      <p className="mt-2 text-sm leading-6 text-soft">{selectedEntry.whyItMatters}</p>
                    </div>
                  </section>
                ) : (
                  <p className="text-sm text-muted">No glossary terms available yet.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
