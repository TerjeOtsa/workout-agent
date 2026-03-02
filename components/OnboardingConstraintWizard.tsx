"use client";

import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { cn } from "@/lib/utils";

type SplitOverrideValue = "" | "AUTO" | "PPL" | "UPPER_LOWER" | "FULL_BODY";

type ConstraintDefaults = {
  frequencyMin: number | null;
  frequencyMax: number | null;
  preferredSplit: "PPL" | "UPPER_LOWER" | "FULL_BODY" | "CUSTOM" | null;
  sessionMinutes: number | null;
  equipment: string[];
  primaryGoals: string[];
  focusAreas: string[];
  likedExercises: string[];
  dislikedExercises: string[];
  injuries: string[];
  painMentions: string[];
};

type OnboardingConstraintWizardProps = {
  defaults: ConstraintDefaults;
  equipmentSuggestions: string[];
  exerciseSuggestions: string[];
};

const PRIMARY_GOAL_OPTIONS = ["strength", "hypertrophy", "endurance", "rehab", "fat_loss"] as const;
const FOCUS_AREA_OPTIONS = ["legs", "glutes", "back", "chest", "shoulders", "arms", "core"] as const;

const STEP_DEFS = [
  { id: "frequency", title: "Frequency", helper: "How many days can you realistically train?" },
  { id: "split", title: "Split", helper: "Pick a split or let the planner infer one." },
  { id: "duration", title: "Session length", helper: "Keep sessions inside the time you actually have." },
  { id: "equipment", title: "Equipment", helper: "Add gear and equipment limits one item at a time." },
  { id: "primaryGoals", title: "Primary goal", helper: "This changes exercise selection and progression style." },
  { id: "focusAreas", title: "Focus areas", helper: "Choose where extra volume should go." },
  { id: "likedExercises", title: "Liked exercises", helper: "Add lifts you want more of." },
  { id: "dislikedExercises", title: "Exercises to avoid", helper: "Add lifts the planner should filter or minimize." },
  { id: "injuries", title: "Injuries", helper: "Stored so safer substitutions can be applied." },
  { id: "painMentions", title: "Pain triggers", helper: "Examples: knee pain on squats, shoulder pain overhead." },
] as const;

type StepId = (typeof STEP_DEFS)[number]["id"];

type ChipInputProps = {
  title: string;
  helper: string;
  placeholder: string;
  items: string[];
  inputValue: string;
  onInputValueChange: (value: string) => void;
  onAddItem: (value: string) => void;
  onRemoveItem: (value: string) => void;
  suggestions: string[];
};

function normalizeEntry(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

function normalizeKey(value: string) {
  return normalizeEntry(value).toLowerCase();
}

function dedupe(values: string[]) {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const value of values) {
    const normalized = normalizeEntry(value);
    const key = normalizeKey(normalized);
    if (!normalized || seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push(normalized);
  }

  return result;
}

function StepChip({ label, active, completed }: { label: string; active: boolean; completed: boolean }) {
  return (
    <div
      className={cn(
        "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
        active
          ? "border-teal-300/40 bg-teal-300/18 text-teal-100"
          : completed
            ? "border-white/12 bg-white/6 text-soft"
            : "border-white/10 bg-transparent text-muted",
      )}
    >
      {label}
    </div>
  );
}

function ChipInput({
  title,
  helper,
  placeholder,
  items,
  inputValue,
  onInputValueChange,
  onAddItem,
  onRemoveItem,
  suggestions,
}: ChipInputProps) {
  const existing = useMemo(() => new Set(items.map(normalizeKey)), [items]);
  const filteredSuggestions = useMemo(() => {
    const query = normalizeKey(inputValue);
    const base = query
      ? suggestions.filter((suggestion) => normalizeKey(suggestion).includes(query))
      : suggestions;

    return base
      .filter((suggestion) => !existing.has(normalizeKey(suggestion)))
      .slice(0, 8);
  }, [existing, inputValue, suggestions]);

  const canAdd = normalizeEntry(inputValue).length > 0;

  function submitCurrentValue() {
    if (!canAdd) {
      return;
    }
    onAddItem(inputValue);
    onInputValueChange("");
  }

  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-semibold text-main">{title}</p>
        <p className="mt-1 text-sm leading-6 text-muted">{helper}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {items.length > 0 ? (
          items.map((item) => (
            <span key={item} className="chip chip-accent">
              {item}
              <button
                type="button"
                onClick={() => onRemoveItem(item)}
                className="rounded-full border border-teal-200/30 px-1.5 py-0.5 text-[10px] font-semibold text-teal-50 hover:bg-white/10"
                aria-label={`Remove ${item}`}
              >
                x
              </button>
            </span>
          ))
        ) : (
          <span className="chip">No items added yet</span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={inputValue}
          onChange={(event) => onInputValueChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === ",") {
              event.preventDefault();
              submitCurrentValue();
            }
          }}
          placeholder={placeholder}
          className="min-w-[220px] flex-1 px-3 py-3 text-sm"
        />
        <button type="button" onClick={submitCurrentValue} disabled={!canAdd} className="btn-secondary px-4 py-3">
          Add
        </button>
      </div>

      {filteredSuggestions.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {filteredSuggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => onAddItem(suggestion)}
              className="chip hover:bg-white/10"
            >
              {suggestion}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function OnboardingConstraintWizard({
  defaults,
  equipmentSuggestions,
  exerciseSuggestions,
}: OnboardingConstraintWizardProps) {
  const [stepIndex, setStepIndex] = useState(0);

  const [frequencyMin, setFrequencyMin] = useState(defaults.frequencyMin ? String(defaults.frequencyMin) : "");
  const [frequencyMax, setFrequencyMax] = useState(defaults.frequencyMax ? String(defaults.frequencyMax) : "");
  const [preferredSplit, setPreferredSplit] = useState<SplitOverrideValue>(() => {
    if (!defaults.preferredSplit || defaults.preferredSplit === "CUSTOM") {
      return "";
    }
    return defaults.preferredSplit;
  });
  const [sessionMinutes, setSessionMinutes] = useState(defaults.sessionMinutes ? String(defaults.sessionMinutes) : "");

  const [equipment, setEquipment] = useState(() => dedupe(defaults.equipment));
  const [primaryGoals, setPrimaryGoals] = useState(() => dedupe(defaults.primaryGoals));
  const [focusAreas, setFocusAreas] = useState(() => dedupe(defaults.focusAreas));
  const [likedExercises, setLikedExercises] = useState(() => dedupe(defaults.likedExercises));
  const [dislikedExercises, setDislikedExercises] = useState(() => dedupe(defaults.dislikedExercises));
  const [injuries, setInjuries] = useState(() => dedupe(defaults.injuries));
  const [painMentions, setPainMentions] = useState(() => dedupe(defaults.painMentions));

  const [equipmentInput, setEquipmentInput] = useState("");
  const [likedInput, setLikedInput] = useState("");
  const [dislikedInput, setDislikedInput] = useState("");
  const [injuryInput, setInjuryInput] = useState("");
  const [painInput, setPainInput] = useState("");

  const equipmentSuggestionList = useMemo(
    () => dedupe(equipmentSuggestions).sort((a, b) => a.localeCompare(b)),
    [equipmentSuggestions],
  );
  const exerciseSuggestionList = useMemo(
    () => dedupe(exerciseSuggestions).sort((a, b) => a.localeCompare(b)),
    [exerciseSuggestions],
  );

  const completedLookup = useMemo(() => {
    const checks: Record<StepId, boolean> = {
      frequency: Boolean(frequencyMin.trim() || frequencyMax.trim()),
      split: Boolean(preferredSplit),
      duration: Boolean(sessionMinutes.trim()),
      equipment: equipment.length > 0,
      primaryGoals: primaryGoals.length > 0,
      focusAreas: focusAreas.length > 0,
      likedExercises: likedExercises.length > 0,
      dislikedExercises: dislikedExercises.length > 0,
      injuries: injuries.length > 0,
      painMentions: painMentions.length > 0,
    };

    return checks;
  }, [
    dislikedExercises.length,
    equipment.length,
    focusAreas.length,
    frequencyMax,
    frequencyMin,
    injuries.length,
    likedExercises.length,
    painMentions.length,
    preferredSplit,
    primaryGoals.length,
    sessionMinutes,
  ]);

  const completedCount = STEP_DEFS.reduce((count, step) => (completedLookup[step.id] ? count + 1 : count), 0);
  const progressPercent = Math.round((completedCount / STEP_DEFS.length) * 100);
  const activeStep = STEP_DEFS[stepIndex];
  const atFirstStep = stepIndex === 0;
  const atLastStep = stepIndex === STEP_DEFS.length - 1;

  function addToList(value: string, setList: Dispatch<SetStateAction<string[]>>) {
    const normalized = normalizeEntry(value);
    if (!normalized) {
      return;
    }
    setList((previous) => dedupe([...previous, normalized]));
  }

  function removeFromList(value: string, setList: Dispatch<SetStateAction<string[]>>) {
    const target = normalizeKey(value);
    setList((previous) => previous.filter((item) => normalizeKey(item) !== target));
  }

  function toggleOption(value: string, setList: Dispatch<SetStateAction<string[]>>) {
    const key = normalizeKey(value);
    setList((previous) => {
      const existing = previous.some((item) => normalizeKey(item) === key);
      if (existing) {
        return previous.filter((item) => normalizeKey(item) !== key);
      }
      return dedupe([...previous, value]);
    });
  }

  return (
    <div className="space-y-4 rounded-2xl border border-white/10 bg-white/4 p-4">
      <input type="hidden" name="frequencyMin" value={frequencyMin} />
      <input type="hidden" name="frequencyMax" value={frequencyMax} />
      <input type="hidden" name="preferredSplit" value={preferredSplit} />
      <input type="hidden" name="sessionMinutes" value={sessionMinutes} />

      {equipment.map((item, index) => (
        <input key={`equipment-${index}-${item}`} type="hidden" name="equipment" value={item} />
      ))}
      {primaryGoals.map((item, index) => (
        <input key={`goal-${index}-${item}`} type="hidden" name="primaryGoals" value={item} />
      ))}
      {focusAreas.map((item, index) => (
        <input key={`focus-${index}-${item}`} type="hidden" name="focusAreas" value={item} />
      ))}
      {likedExercises.map((item, index) => (
        <input key={`liked-${index}-${item}`} type="hidden" name="likedExercises" value={item} />
      ))}
      {dislikedExercises.map((item, index) => (
        <input key={`disliked-${index}-${item}`} type="hidden" name="dislikedExercises" value={item} />
      ))}
      {injuries.map((item, index) => (
        <input key={`injury-${index}-${item}`} type="hidden" name="injuries" value={item} />
      ))}
      {painMentions.map((item, index) => (
        <input key={`pain-${index}-${item}`} type="hidden" name="painMentions" value={item} />
      ))}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="section-kicker">Planner constraints</p>
            <p className="mt-1 text-sm font-semibold text-main">
              Step {stepIndex + 1} of {STEP_DEFS.length}: {activeStep.title}
            </p>
          </div>
          <p className="text-xs font-medium text-muted">{progressPercent}% filled</p>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-white/8">
          <div
            className="h-full rounded-full bg-gradient-to-r from-teal-400 via-cyan-400 to-sky-400 transition-[width] duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {STEP_DEFS.map((step, index) => (
            <button key={step.id} type="button" onClick={() => setStepIndex(index)}>
              <StepChip label={step.title} active={index === stepIndex} completed={completedLookup[step.id]} />
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-slate-950/35 p-4">
        <p className="text-sm font-semibold text-main">{activeStep.title}</p>
        <p className="mt-1 text-sm leading-6 text-muted">{activeStep.helper}</p>

        <div className="mt-4">
          {activeStep.id === "frequency" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">
                  Minimum days
                </span>
                <input
                  type="number"
                  min={1}
                  max={7}
                  value={frequencyMin}
                  onChange={(event) => setFrequencyMin(event.target.value)}
                  className="w-full px-3 py-3 text-sm"
                  placeholder="e.g. 4"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">
                  Maximum days
                </span>
                <input
                  type="number"
                  min={1}
                  max={7}
                  value={frequencyMax}
                  onChange={(event) => setFrequencyMax(event.target.value)}
                  className="w-full px-3 py-3 text-sm"
                  placeholder="e.g. 6"
                />
              </label>
            </div>
          ) : null}

          {activeStep.id === "split" ? (
            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">
                Preferred split
              </span>
              <select
                value={preferredSplit}
                onChange={(event) => setPreferredSplit(event.target.value as SplitOverrideValue)}
                className="w-full px-3 py-3 text-sm"
              >
                <option value="">Use parsed split from goal text</option>
                <option value="AUTO">Force auto split</option>
                <option value="PPL">PPL</option>
                <option value="UPPER_LOWER">Upper / Lower</option>
                <option value="FULL_BODY">Full Body</option>
              </select>
            </label>
          ) : null}

          {activeStep.id === "duration" ? (
            <label className="block max-w-xs">
              <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted">
                Session minutes
              </span>
              <input
                type="number"
                min={20}
                max={180}
                value={sessionMinutes}
                onChange={(event) => setSessionMinutes(event.target.value)}
                className="w-full px-3 py-3 text-sm"
                placeholder="e.g. 45"
              />
            </label>
          ) : null}

          {activeStep.id === "equipment" ? (
            <ChipInput
              title="Equipment and constraints"
              helper="Examples: home gym, dumbbells, no machines, cable, barbell."
              placeholder="Type equipment and press Enter"
              items={equipment}
              inputValue={equipmentInput}
              onInputValueChange={setEquipmentInput}
              onAddItem={(value) => addToList(value, setEquipment)}
              onRemoveItem={(value) => removeFromList(value, setEquipment)}
              suggestions={equipmentSuggestionList}
            />
          ) : null}

          {activeStep.id === "primaryGoals" ? (
            <div className="space-y-3">
              <p className="text-sm text-muted">Choose one or more goals.</p>
              <div className="flex flex-wrap gap-2">
                {PRIMARY_GOAL_OPTIONS.map((option) => {
                  const selected = primaryGoals.some((goal) => normalizeKey(goal) === normalizeKey(option));
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => toggleOption(option, setPrimaryGoals)}
                      className={cn(
                        "rounded-full border px-3 py-2 text-xs font-semibold transition-colors",
                        selected
                          ? "border-teal-300/40 bg-teal-300/18 text-teal-100"
                          : "border-white/10 bg-white/5 text-soft hover:bg-white/10",
                      )}
                    >
                      {option.replaceAll("_", " ")}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {activeStep.id === "focusAreas" ? (
            <div className="space-y-3">
              <p className="text-sm text-muted">Choose where you want extra attention.</p>
              <div className="flex flex-wrap gap-2">
                {FOCUS_AREA_OPTIONS.map((option) => {
                  const selected = focusAreas.some((goal) => normalizeKey(goal) === normalizeKey(option));
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => toggleOption(option, setFocusAreas)}
                      className={cn(
                        "rounded-full border px-3 py-2 text-xs font-semibold transition-colors",
                        selected
                          ? "border-teal-300/40 bg-teal-300/18 text-teal-100"
                          : "border-white/10 bg-white/5 text-soft hover:bg-white/10",
                      )}
                    >
                      {option}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {activeStep.id === "likedExercises" ? (
            <ChipInput
              title="Liked exercises"
              helper="These are prioritized when the week and sessions are generated."
              placeholder="Type an exercise you like"
              items={likedExercises}
              inputValue={likedInput}
              onInputValueChange={setLikedInput}
              onAddItem={(value) => addToList(value, setLikedExercises)}
              onRemoveItem={(value) => removeFromList(value, setLikedExercises)}
              suggestions={exerciseSuggestionList}
            />
          ) : null}

          {activeStep.id === "dislikedExercises" ? (
            <ChipInput
              title="Exercises to avoid"
              helper="These are filtered out or replaced when possible."
              placeholder="Type an exercise to avoid"
              items={dislikedExercises}
              inputValue={dislikedInput}
              onInputValueChange={setDislikedInput}
              onAddItem={(value) => addToList(value, setDislikedExercises)}
              onRemoveItem={(value) => removeFromList(value, setDislikedExercises)}
              suggestions={exerciseSuggestionList}
            />
          ) : null}

          {activeStep.id === "injuries" ? (
            <ChipInput
              title="Injuries"
              helper="Examples: left knee, lower back, right shoulder."
              placeholder="Type injury context"
              items={injuries}
              inputValue={injuryInput}
              onInputValueChange={setInjuryInput}
              onAddItem={(value) => addToList(value, setInjuries)}
              onRemoveItem={(value) => removeFromList(value, setInjuries)}
              suggestions={[]}
            />
          ) : null}

          {activeStep.id === "painMentions" ? (
            <ChipInput
              title="Pain triggers"
              helper="Add recurring patterns so the planner can be more conservative."
              placeholder="Type pain mention"
              items={painMentions}
              inputValue={painInput}
              onInputValueChange={setPainInput}
              onAddItem={(value) => addToList(value, setPainMentions)}
              onRemoveItem={(value) => removeFromList(value, setPainMentions)}
              suggestions={[]}
            />
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setStepIndex((current) => Math.max(0, current - 1))}
          disabled={atFirstStep}
          className="btn-secondary px-4 py-2.5"
        >
          Back
        </button>
        <button
          type="button"
          onClick={() => setStepIndex((current) => Math.min(STEP_DEFS.length - 1, current + 1))}
          disabled={atLastStep}
          className="btn-primary px-4 py-2.5"
        >
          {atLastStep ? "All steps reached" : "Next constraint"}
        </button>
      </div>
    </div>
  );
}
