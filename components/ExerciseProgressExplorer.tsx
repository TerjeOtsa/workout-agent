"use client";

import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";

type BodyPart = "chest" | "back" | "shoulders" | "arms" | "legs";

type ExerciseProgressPoint = {
  dateIso: string;
  dateLabel: string;
  weightKg: number;
};

export type ExerciseProgressEntry = {
  exerciseName: string;
  bodyPart: BodyPart;
  sessionCount: number;
  latestDateIso: string;
  latestDateLabel: string;
  latestWeightKg: number;
  bestWeightKg: number;
  points: ExerciseProgressPoint[];
};

const BODY_PARTS: Array<{ key: BodyPart; label: string }> = [
  { key: "chest", label: "Chest" },
  { key: "back", label: "Back" },
  { key: "shoulders", label: "Shoulders" },
  { key: "arms", label: "Arms" },
  { key: "legs", label: "Legs" },
];

type ExplorerProps = {
  entries: ExerciseProgressEntry[];
};

export function ExerciseProgressExplorer({ entries }: ExplorerProps) {
  const groupedEntries = useMemo(() => {
    const groups = new Map<BodyPart, ExerciseProgressEntry[]>();
    for (const bodyPart of BODY_PARTS) {
      groups.set(bodyPart.key, []);
    }

    for (const entry of entries) {
      groups.get(entry.bodyPart)?.push(entry);
    }

    for (const list of groups.values()) {
      list.sort((a, b) => {
        if (b.sessionCount !== a.sessionCount) {
          return b.sessionCount - a.sessionCount;
        }
        return new Date(b.latestDateIso).getTime() - new Date(a.latestDateIso).getTime();
      });
    }

    return groups;
  }, [entries]);

  const firstBodyPart = useMemo(
    () => BODY_PARTS.find((bodyPart) => (groupedEntries.get(bodyPart.key)?.length ?? 0) > 0)?.key ?? "chest",
    [groupedEntries],
  );

  const [selectedBodyPart, setSelectedBodyPart] = useState<BodyPart>(firstBodyPart);
  const exerciseOptions = groupedEntries.get(selectedBodyPart) ?? [];
  const [selectedExerciseName, setSelectedExerciseName] = useState<string>(exerciseOptions[0]?.exerciseName ?? "");

  useEffect(() => {
    setSelectedBodyPart(firstBodyPart);
  }, [firstBodyPart]);

  useEffect(() => {
    if (!exerciseOptions.some((entry) => entry.exerciseName === selectedExerciseName)) {
      setSelectedExerciseName(exerciseOptions[0]?.exerciseName ?? "");
    }
  }, [exerciseOptions, selectedExerciseName]);

  const selectedExercise =
    exerciseOptions.find((entry) => entry.exerciseName === selectedExerciseName) ?? exerciseOptions[0] ?? null;

  if (entries.length === 0) {
    return (
      <div className="panel-soft p-5">
        <p className="text-base font-semibold text-main">No exercise history yet</p>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-soft">
          Finish a few sessions and log working sets. This view will then show each exercise and how the load has moved
          over time.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
        {BODY_PARTS.map((bodyPart) => {
          const count = groupedEntries.get(bodyPart.key)?.length ?? 0;
          const active = bodyPart.key === selectedBodyPart;
          return (
            <button
              key={bodyPart.key}
              type="button"
              onClick={() => setSelectedBodyPart(bodyPart.key)}
              className={cn(
                "rounded-2xl border px-4 py-3 text-left transition",
                active
                  ? "border-teal-300/40 bg-teal-400/15 text-main"
                  : "border-white/10 bg-white/5 text-soft hover:bg-white/8",
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-base font-semibold">{bodyPart.label}</span>
                <span className="rounded-full bg-black/20 px-2.5 py-1 text-xs font-semibold text-soft">{count}</span>
              </div>
              <p className="mt-1 text-sm text-muted">{count === 1 ? "1 exercise" : `${count} exercises`}</p>
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 xl:grid-cols-[300px_minmax(0,1fr)]">
        <div className="panel-soft p-3">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <p className="text-lg font-semibold text-main">Exercises</p>
              <p className="text-sm text-muted">Most logged first</p>
            </div>
            <span className="chip">{BODY_PARTS.find((item) => item.key === selectedBodyPart)?.label}</span>
          </div>

          <div className="space-y-2 xl:max-h-[34rem] xl:overflow-y-auto xl:pr-1">
            {exerciseOptions.length > 0 ? (
              exerciseOptions.map((entry) => {
                const active = entry.exerciseName === selectedExercise?.exerciseName;
                return (
                  <button
                    key={entry.exerciseName}
                    type="button"
                    onClick={() => setSelectedExerciseName(entry.exerciseName)}
                    className={cn(
                      "w-full rounded-2xl border px-4 py-3 text-left transition",
                      active
                        ? "border-teal-300/40 bg-teal-400/15"
                        : "border-white/10 bg-white/4 hover:bg-white/8",
                    )}
                  >
                    <p className="text-base font-semibold text-main">{entry.exerciseName}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-soft">
                      <span>{entry.sessionCount} sessions</span>
                      <span className="text-muted">/</span>
                      <span>Best {entry.bestWeightKg.toFixed(1)} kg</span>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-muted">Last logged {entry.latestDateLabel}</p>
                  </button>
                );
              })
            ) : (
              <div className="rounded-2xl border border-white/10 bg-white/4 px-4 py-5 text-sm text-soft">
                No logged exercises for this body part yet.
              </div>
            )}
          </div>
        </div>

        <div className="panel-soft p-4 md:p-5">
          {selectedExercise ? (
            <ExerciseChartPanel entry={selectedExercise} />
          ) : (
            <div className="flex min-h-[24rem] items-center justify-center rounded-2xl border border-dashed border-white/12 bg-white/3 px-6 text-center text-soft">
              Pick an exercise to see how the load has moved over time.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ExerciseChartPanel({ entry }: { entry: ExerciseProgressEntry }) {
  const chart = useMemo(() => buildChartModel(entry.points), [entry.points]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="section-kicker">Exercise progress</p>
          <h3 className="mt-2 text-3xl font-semibold tracking-tight text-main">{entry.exerciseName}</h3>
          <p className="mt-2 text-base text-soft">Weight on the bar over time from your heaviest set in each session.</p>
        </div>
        <span className="chip chip-accent">{entry.sessionCount} logged sessions</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Latest" value={`${entry.latestWeightKg.toFixed(1)} kg`} note={entry.latestDateLabel} />
        <StatCard label="Best" value={`${entry.bestWeightKg.toFixed(1)} kg`} note="Heaviest logged set" />
        <StatCard
          label="Change"
          value={`${chart.change >= 0 ? "+" : ""}${chart.change.toFixed(1)} kg`}
          note={chart.change >= 0 ? "Up from first log" : "Below first log"}
        />
      </div>

      <div className="rounded-[1.25rem] border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.04),rgba(255,255,255,0.02))] p-3 md:p-4">
        <div className="mb-2 flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-soft">Weight progression</p>
          <p className="text-xs text-muted">X axis: time | Y axis: weight</p>
        </div>

        <svg viewBox={`0 0 ${chart.width} ${chart.height}`} className="h-[20rem] w-full overflow-visible">
          <defs>
            <linearGradient id="progress-line" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#67e8f9" />
              <stop offset="100%" stopColor="#2dd4bf" />
            </linearGradient>
            <linearGradient id="progress-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgba(45, 212, 191, 0.35)" />
              <stop offset="100%" stopColor="rgba(45, 212, 191, 0.02)" />
            </linearGradient>
          </defs>

          {chart.yTicks.map((tick) => (
            <g key={tick.value}>
              <line
                x1={chart.padding.left}
                x2={chart.width - chart.padding.right}
                y1={tick.y}
                y2={tick.y}
                stroke="rgba(159, 176, 199, 0.14)"
                strokeWidth="1"
              />
              <text x={chart.padding.left - 12} y={tick.y + 4} textAnchor="end" fontSize="12" fill="#9fb0c7">
                {tick.label}
              </text>
            </g>
          ))}

          <path d={chart.areaPath} fill="url(#progress-fill)" />
          <path d={chart.linePath} fill="none" stroke="url(#progress-line)" strokeWidth="4" strokeLinecap="round" />

          {chart.points.map((point, index) => (
            <g key={`${point.dateIso}-${index}`}>
              <circle cx={point.x} cy={point.y} r="6" fill="#081120" stroke="#67e8f9" strokeWidth="3" />
              <text x={point.x} y={point.y - 14} textAnchor="middle" fontSize="12" fill="#d7e0ee">
                {point.weightKg.toFixed(1)}
              </text>
            </g>
          ))}

          <line
            x1={chart.padding.left}
            x2={chart.width - chart.padding.right}
            y1={chart.height - chart.padding.bottom}
            y2={chart.height - chart.padding.bottom}
            stroke="rgba(159, 176, 199, 0.18)"
            strokeWidth="1"
          />

          {chart.xTicks.map((tick) => (
            <g key={`${tick.dateIso}-${tick.label}`}>
              <line
                x1={tick.x}
                x2={tick.x}
                y1={chart.height - chart.padding.bottom}
                y2={chart.height - chart.padding.bottom + 6}
                stroke="rgba(159, 176, 199, 0.28)"
                strokeWidth="1"
              />
              <text
                x={tick.x}
                y={chart.height - chart.padding.bottom + 22}
                textAnchor="middle"
                fontSize="12"
                fill="#9fb0c7"
              >
                {tick.label}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

function StatCard({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-4">
      <p className="text-sm font-semibold uppercase tracking-[0.16em] text-muted">{label}</p>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-main">{value}</p>
      <p className="mt-2 text-sm text-soft">{note}</p>
    </div>
  );
}

function buildChartModel(points: ExerciseProgressPoint[]) {
  const width = 760;
  const height = 360;
  const padding = { top: 24, right: 24, bottom: 40, left: 56 };

  const timestamps = points.map((point) => new Date(point.dateIso).getTime());
  const weights = points.map((point) => point.weightKg);

  const minTime = Math.min(...timestamps);
  const maxTime = Math.max(...timestamps);
  const minWeight = Math.min(...weights);
  const maxWeight = Math.max(...weights);
  const yRangeBase = maxWeight - minWeight;
  const yPadding = yRangeBase === 0 ? Math.max(2.5, maxWeight * 0.05 || 2.5) : yRangeBase * 0.18;
  const domainMin = Math.max(0, minWeight - yPadding);
  const domainMax = maxWeight + yPadding;
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;

  const resolvedPoints = points.map((point, index) => {
    const timestamp = new Date(point.dateIso).getTime();
    const xRatio = maxTime === minTime ? 0.5 : (timestamp - minTime) / (maxTime - minTime);
    const yRatio = domainMax === domainMin ? 0.5 : (point.weightKg - domainMin) / (domainMax - domainMin);
    return {
      ...point,
      index,
      x: padding.left + innerWidth * xRatio,
      y: height - padding.bottom - innerHeight * yRatio,
    };
  });

  const linePath = resolvedPoints
    .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x.toFixed(2)} ${point.y.toFixed(2)}`)
    .join(" ");

  const lastPoint = resolvedPoints[resolvedPoints.length - 1];
  const firstPoint = resolvedPoints[0];
  const areaPath = `${linePath} L ${lastPoint.x.toFixed(2)} ${(height - padding.bottom).toFixed(2)} L ${firstPoint.x.toFixed(2)} ${(height - padding.bottom).toFixed(2)} Z`;

  const yTicks = Array.from({ length: 4 }, (_, index) => {
    const value = domainMin + ((domainMax - domainMin) * index) / 3;
    const y = height - padding.bottom - (innerHeight * index) / 3;
    return {
      value,
      y,
      label: value.toFixed(0),
    };
  }).reverse();

  const xTicks = getTickIndexes(points.length).map((tickIndex) => {
    const point = resolvedPoints[tickIndex];
    return {
      x: point.x,
      label: shortenDateLabel(point.dateLabel),
      dateIso: point.dateIso,
    };
  });

  return {
    width,
    height,
    padding,
    points: resolvedPoints,
    linePath,
    areaPath,
    xTicks,
    yTicks,
    change: points[points.length - 1].weightKg - points[0].weightKg,
  };
}

function getTickIndexes(length: number) {
  if (length <= 3) {
    return Array.from({ length }, (_, index) => index);
  }

  const indexes = new Set<number>([0, Math.floor((length - 1) / 2), length - 1]);
  if (length >= 5) {
    indexes.add(Math.floor((length - 1) / 3));
    indexes.add(Math.floor(((length - 1) * 2) / 3));
  }

  return Array.from(indexes).sort((a, b) => a - b);
}

function shortenDateLabel(value: string) {
  const parts = value.split(" ");
  if (parts.length >= 3) {
    return `${parts[1].replace(",", "")} ${parts[2]}`;
  }
  return value;
}

