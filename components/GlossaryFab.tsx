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
        className="fixed right-4 bottom-4 z-40 inline-flex h-12 w-12 items-center justify-center rounded-full bg-slate-900 text-white shadow-lg ring-2 ring-teal-500/50 hover:bg-slate-800"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="w-full max-w-4xl rounded-xl border border-slate-300 bg-white p-4 text-slate-900 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">{title}</h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md border border-slate-300 px-2 py-1 text-sm text-slate-700 hover:bg-slate-100"
              >
                Close
              </button>
            </div>
            <div className="grid gap-4 md:grid-cols-[1fr_1.4fr]">
              <div className="max-h-[65vh] overflow-y-auto rounded-md border border-slate-200 bg-slate-50 p-2">
                <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">All Terms</p>
                <div className="space-y-1">
                  {entries.map((entry) => (
                    <button
                      key={entry.term}
                      type="button"
                      onClick={() => setSelectedTerm(entry.term)}
                      className={`w-full rounded-md px-2 py-2 text-left text-sm transition-colors ${
                        selectedEntry?.term === entry.term
                          ? "bg-teal-100 font-semibold text-teal-900"
                          : "text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      {entry.term}
                    </button>
                  ))}
                </div>
              </div>
              <div className="max-h-[65vh] overflow-y-auto rounded-md border border-slate-200 bg-white p-3">
                {selectedEntry ? (
                  <section>
                    <p className="text-base font-semibold text-slate-900">{selectedEntry.term}</p>
                    <div className="mt-3 space-y-3">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">What it means</p>
                        <p className="mt-1 text-sm text-slate-700">{selectedEntry.meaning}</p>
                      </div>
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">Why it matters</p>
                        <p className="mt-1 text-sm text-slate-700">{selectedEntry.whyItMatters}</p>
                      </div>
                    </div>
                  </section>
                ) : (
                  <p className="text-sm text-slate-600">No glossary terms available yet.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
