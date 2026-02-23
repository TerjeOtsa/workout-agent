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
  { id: "frequency", title: "Frequency", helper: "Set how many training days per week you can realistically hit." },
  { id: "split", title: "Split", helper: "Pick a split or leave it on parsed mode from your natural-language goal." },
  { id: "duration", title: "Session Length", helper: "Set your session cap so plans fit your actual schedule." },
  { id: "equipment", title: "Equipment", helper: "Add equipment and constraints one item at a time." },
  { id: "primaryGoals", title: "Primary Goal", helper: "Choose one or more goals to steer progression style." },
  { id: "focusAreas", title: "Focus Areas", helper: "Choose body areas to prioritize in weekly programming." },
  { id: "likedExercises", title: "Liked Exercises", helper: "Add exercises you want more of." },
  { id: "dislikedExercises", title: "Disliked Exercises", helper: "Add exercises to avoid or minimize." },
  { id: "injuries", title: "Injuries", helper: "Add known injuries so safety constraints can apply." },
  { id: "painMentions", title: "Pain Mentions", helper: "Add recurring pain triggers to inform safer substitutions." },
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
    <div className="space-y-2">
      <p className="text-sm font-semibold text-slate-900">{title}</p>
      <p className="text-xs text-slate-600">{helper}</p>
      <div className="flex flex-wrap gap-2">
        {items.length > 0 ? (
          items.map((item) => (
            <span
              key={item}
              className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-2 py-1 text-xs font-medium text-teal-900"
            >
              {item}
              <button
                type="button"
                onClick={() => onRemoveItem(item)}
                className="rounded-full border border-teal-300 px-1 text-[10px] font-semibold text-teal-800 hover:bg-teal-100"
                aria-label={`Remove ${item}`}
              >
                x
              </button>
            </span>
          ))
        ) : (
          <span className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-500">No items added yet.</span>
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
          className="min-w-[220px] flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="button"
          onClick={submitCurrentValue}
          disabled={!canAdd}
          className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-400"
        >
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
              className="rounded-full border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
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

  const completedCount = useMemo(() => {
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

    return STEP_DEFS.reduce((count, step) => (checks[step.id] ? count + 1 : count), 0);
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
    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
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

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold text-slate-900">Constraint Wizard</p>
          <p className="text-xs text-slate-600">Step {stepIndex + 1} of {STEP_DEFS.length}</p>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-gradient-to-r from-teal-600 to-cyan-500 transition-[width] duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
        <p className="text-xs text-slate-600">{progressPercent}% complete ({completedCount}/{STEP_DEFS.length} constraints filled)</p>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <p className="text-sm font-semibold text-slate-900">{activeStep.title}</p>
        <p className="mb-3 text-xs text-slate-600">{activeStep.helper}</p>

        {activeStep.id === "frequency" ? (
          <div className="grid gap-3 md:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-600">Frequency Min</span>
              <input
                type="number"
                min={1}
                max={7}
                value={frequencyMin}
                onChange={(event) => setFrequencyMin(event.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g. 4"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-600">Frequency Max</span>
              <input
                type="number"
                min={1}
                max={7}
                value={frequencyMax}
                onChange={(event) => setFrequencyMax(event.target.value)}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                placeholder="e.g. 6"
              />
            </label>
          </div>
        ) : null}

        {activeStep.id === "split" ? (
          <label className="block">
            <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-600">Preferred Split</span>
            <select
              value={preferredSplit}
              onChange={(event) => setPreferredSplit(event.target.value as SplitOverrideValue)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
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
            <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-600">Session Minutes</span>
            <input
              type="number"
              min={20}
              max={180}
              value={sessionMinutes}
              onChange={(event) => setSessionMinutes(event.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              placeholder="e.g. 45"
            />
          </label>
        ) : null}

        {activeStep.id === "equipment" ? (
          <ChipInput
            title="Equipment & constraints"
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
          <div className="space-y-2">
            <p className="text-xs text-slate-600">Select one or more:</p>
            <div className="flex flex-wrap gap-2">
              {PRIMARY_GOAL_OPTIONS.map((option) => {
                const selected = primaryGoals.some((goal) => normalizeKey(goal) === normalizeKey(option));
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => toggleOption(option, setPrimaryGoals)}
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                      selected
                        ? "border-teal-300 bg-teal-600 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100",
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
          <div className="space-y-2">
            <p className="text-xs text-slate-600">Select one or more:</p>
            <div className="flex flex-wrap gap-2">
              {FOCUS_AREA_OPTIONS.map((option) => {
                const selected = focusAreas.some((goal) => normalizeKey(goal) === normalizeKey(option));
                return (
                  <button
                    key={option}
                    type="button"
                    onClick={() => toggleOption(option, setFocusAreas)}
                    className={cn(
                      "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                      selected
                        ? "border-teal-300 bg-teal-600 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100",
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
            helper="These are prioritized when generating sessions."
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
            title="Disliked exercises"
            helper="These are filtered out or deprioritized."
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
            helper="Add injuries one by one (example: left knee, lower back)."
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
            title="Pain mentions"
            helper="Add pain triggers (example: knee pain on squats)."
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

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setStepIndex((current) => Math.max(0, current - 1))}
          disabled={atFirstStep}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Back
        </button>
        <button
          type="button"
          onClick={() => setStepIndex((current) => Math.min(STEP_DEFS.length - 1, current + 1))}
          disabled={atLastStep}
          className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-500"
        >
          {atLastStep ? "All Steps Reached" : "Next Constraint"}
        </button>
      </div>
    </div>
  );
}
