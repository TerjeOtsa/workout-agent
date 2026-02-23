export type PreferredSplit = "PPL" | "UPPER_LOWER" | "FULL_BODY" | "CUSTOM";

export type ParsedGoalProfile = {
  frequencyMin: number | null;
  frequencyMax: number | null;
  preferredSplit: PreferredSplit | null;
  equipment: string[];
  sessionMinutes: number | null;
  primaryGoals: string[];
  focusAreas: string[];
  likedExercises: string[];
  dislikedExercises: string[];
  injuries: string[];
  painMentions: string[];
  rawText: string;
};

const PRIMARY_GOAL_KEYWORDS: Record<string, string[]> = {
  strength: ["strength", "stronger", "powerlifting", "power"],
  hypertrophy: ["hypertrophy", "muscle", "size", "bodybuilding"],
  endurance: ["endurance", "conditioning", "stamina", "cardio"],
  rehab: ["rehab", "recovery", "pain free", "physical therapy", "pt"],
  fat_loss: ["fat loss", "lose weight", "cut", "lean out"],
};

const EXERCISE_TERMS = [
  "back squat",
  "squat",
  "bench press",
  "deadlift",
  "overhead press",
  "lunges",
  "burpees",
  "running",
  "pull-up",
  "pull up",
  "hip thrust",
];

const INJURY_TERMS = [
  "knee",
  "shoulder",
  "hip",
  "back",
  "elbow",
  "wrist",
  "ankle",
  "neck",
  "hamstring",
  "quad",
];

function parseFrequency(normalized: string) {
  const rangeMatch =
    normalized.match(/(\d+)\s*(?:-|to)\s*(\d+)\s*days?\s*(?:per|a)?\s*week/) ??
    normalized.match(/(\d+)\s*(?:-|to)\s*(\d+)\s*x\s*(?:per|a)?\s*week/) ??
    normalized.match(/(\d+)\s*(?:-|to)\s*(\d+)\s*times?\s*(?:per|a)?\s*week/) ??
    normalized.match(/(\d+)\s*(?:-|to)\s*(\d+)\s*sessions?\s*(?:per|a)?\s*week/) ??
    normalized.match(/(\d+)\s*(?:or|\/)\s*(\d+)\s*days?\s*(?:per|a)?\s*week/) ??
    normalized.match(/(\d+)\s*(?:or|\/)\s*(\d+)\s*x\s*(?:per|a)?\s*week/) ??
    normalized.match(/(\d+)\s*(?:or|\/)\s*(\d+)\s*times?\s*(?:per|a)?\s*week/) ??
    normalized.match(/(\d+)\s*(?:or|\/)\s*(\d+)\s*sessions?\s*(?:per|a)?\s*week/);
  if (rangeMatch) {
    const min = Number(rangeMatch[1]);
    const max = Number(rangeMatch[2]);
    if (Number.isFinite(min) && Number.isFinite(max)) {
      return {
        frequencyMin: Math.max(1, Math.min(7, Math.min(min, max))),
        frequencyMax: Math.max(1, Math.min(7, Math.max(min, max))),
      };
    }
  }

  const singleMatch =
    normalized.match(/(\d+)\s*days?\s*(?:per|a)?\s*week/) ??
    normalized.match(/(\d+)\s*x\s*(?:per|a)?\s*week/) ??
    normalized.match(/(\d+)\s*times?\s*(?:per|a)?\s*week/) ??
    normalized.match(/(\d+)\s*sessions?\s*(?:per|a)?\s*week/) ??
    normalized.match(/train(?:ing)?\s*(\d+)\s*(?:days?|times?|sessions?)\s*(?:weekly|per week)/);
  if (singleMatch) {
    const value = Number(singleMatch[1]);
    if (Number.isFinite(value)) {
      const clamped = Math.max(1, Math.min(7, value));
      return {
        frequencyMin: clamped,
        frequencyMax: clamped,
      };
    }
  }

  if (normalized.includes("daily")) {
    return { frequencyMin: 7, frequencyMax: 7 };
  }

  return { frequencyMin: null, frequencyMax: null };
}

function parseSplit(normalized: string): PreferredSplit | null {
  if (
    normalized.includes("push pull legs") ||
    normalized.includes("push/pull/legs") ||
    normalized.includes("push-pull-legs") ||
    normalized.includes("p/p/l") ||
    normalized.includes("ppl")
  ) {
    return "PPL";
  }
  if (
    normalized.includes("upper lower") ||
    normalized.includes("upper/lower") ||
    normalized.includes("upper-lower") ||
    normalized.includes("upper body lower body")
  ) {
    return "UPPER_LOWER";
  }
  if (normalized.includes("full body")) {
    return "FULL_BODY";
  }
  return null;
}

function parseSessionMinutes(normalized: string) {
  const minuteRangeMatch = normalized.match(/(\d+)\s*(?:-|to)\s*(\d+)\s*(?:min|mins|minute|minutes)\b/);
  if (minuteRangeMatch) {
    const first = Number(minuteRangeMatch[1]);
    const second = Number(minuteRangeMatch[2]);
    if (Number.isFinite(first) && Number.isFinite(second)) {
      return Math.min(first, second);
    }
  }

  const minuteMatch =
    normalized.match(/(\d+)\s*(?:min|mins|minute|minutes)/) ??
    normalized.match(/(\d+)\s*m\b/) ??
    normalized.match(/(\d+)\s*(?:max|maximum)\b/);
  if (minuteMatch) {
    const minutes = Number(minuteMatch[1]);
    return Number.isFinite(minutes) ? minutes : null;
  }

  const hourRangeMatch = normalized.match(/(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)\s*(?:h|hr|hour|hours)\b/);
  if (hourRangeMatch) {
    const first = Number(hourRangeMatch[1]);
    const second = Number(hourRangeMatch[2]);
    if (Number.isFinite(first) && Number.isFinite(second)) {
      return Math.round(Math.min(first, second) * 60);
    }
  }

  const hourMatch = normalized.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hour|hours)\b/);
  if (!hourMatch) {
    if (normalized.includes("short sessions")) {
      return 35;
    }
    if (normalized.includes("quick sessions")) {
      return 30;
    }
    return null;
  }
  const hours = Number(hourMatch[1]);
  const minutes = Math.round(hours * 60);
  return Number.isFinite(minutes) ? minutes : null;
}

function parseEquipment(normalized: string) {
  const equipment: string[] = [];
  if (normalized.includes("home gym")) equipment.push("home gym");
  if (normalized.includes("dumbbell")) equipment.push("dumbbells");
  if (normalized.includes("barbell")) equipment.push("barbell");
  if (normalized.includes("kettlebell")) equipment.push("kettlebells");
  if (normalized.includes("band")) equipment.push("resistance bands");
  if (normalized.includes("bodyweight")) equipment.push("bodyweight");
  if (normalized.includes("machine")) equipment.push("machines");
  if (normalized.includes("cable")) equipment.push("cable");
  if (normalized.includes("no machines")) equipment.push("no machines");
  if (normalized.includes("no barbell")) equipment.push("no barbell");
  if (normalized.includes("minimal equipment")) equipment.push("minimal equipment");
  if (normalized.includes("no squat rack")) equipment.push("no squat rack");
  if (normalized.includes("no bench")) equipment.push("no bench");
  if (normalized.includes("smith machine")) equipment.push("smith machine");
  if (normalized.includes("trap bar")) equipment.push("trap bar");
  if (normalized.includes("pull up bar")) equipment.push("pull up bar");
  if (normalized.includes("gym only")) equipment.push("commercial gym");
  if (normalized.includes("apartment")) equipment.push("apartment friendly");
  return [...new Set(equipment)];
}

function parsePrimaryGoals(normalized: string) {
  const goals = new Set<string>();
  for (const [goal, terms] of Object.entries(PRIMARY_GOAL_KEYWORDS)) {
    if (terms.some((term) => normalized.includes(term))) {
      goals.add(goal);
    }
  }

  if (goals.size === 0) {
    if (normalized.includes("build muscle") || normalized.includes("gain muscle")) {
      goals.add("hypertrophy");
    }
    if (normalized.includes("get strong") || normalized.includes("lift heavier")) {
      goals.add("strength");
    }
    if (normalized.includes("lose fat") || normalized.includes("weight loss")) {
      goals.add("fat_loss");
    }
    if (normalized.includes("maintain")) {
      goals.add("maintain");
    }
  }

  if (goals.size === 0) {
    goals.add("hypertrophy");
  }

  return Array.from(goals);
}

function parseFocusAreas(normalized: string) {
  const focusAreas = new Set<string>();
  const terms: Array<{ key: string; patterns: string[] }> = [
    {
      key: "legs",
      patterns: ["focus on legs", "leg focus", "prioritize legs", "more legs", "focus legs"],
    },
    {
      key: "glutes",
      patterns: ["focus on glutes", "glute focus", "prioritize glutes"],
    },
    {
      key: "back",
      patterns: ["focus on back", "back focus", "prioritize back"],
    },
    {
      key: "chest",
      patterns: ["focus on chest", "chest focus", "prioritize chest"],
    },
    {
      key: "shoulders",
      patterns: ["focus on shoulders", "shoulder focus", "prioritize shoulders"],
    },
    {
      key: "arms",
      patterns: ["focus on arms", "arm focus", "prioritize arms", "biceps", "triceps"],
    },
    {
      key: "core",
      patterns: ["focus on core", "ab focus", "prioritize core", "abs"],
    },
  ];

  for (const term of terms) {
    if (term.patterns.some((pattern) => normalized.includes(pattern))) {
      focusAreas.add(term.key);
    }
  }

  if ((normalized.includes("focus") || normalized.includes("prioritize")) && normalized.includes("glute")) {
    focusAreas.add("glutes");
  }

  return Array.from(focusAreas);
}

function parseDislikedExercises(normalized: string) {
  const disliked: string[] = [];
  const dislikePhrases = ["don't like", "do not like", "hate", "avoid", "can't do", "cannot do", "no"];

  for (const exercise of EXERCISE_TERMS) {
    if (
      dislikePhrases.some((phrase) => normalized.includes(`${phrase} ${exercise}`)) ||
      normalized.includes(`avoid ${exercise}`)
    ) {
      disliked.push(exercise);
    }
  }

  return [...new Set(disliked)];
}

function parseLikedExercises(normalized: string) {
  const liked: string[] = [];
  const likePhrases = ["like", "love", "prefer", "enjoy", "want more", "more of"];

  for (const exercise of EXERCISE_TERMS) {
    if (
      likePhrases.some((phrase) => normalized.includes(`${phrase} ${exercise}`)) ||
      normalized.includes(`more ${exercise}`)
    ) {
      liked.push(exercise);
    }
  }

  return [...new Set(liked)];
}

function parseInjuriesAndPain(normalized: string) {
  const injuries: string[] = [];
  const painMentions: string[] = [];

  for (const area of INJURY_TERMS) {
    if (normalized.includes(`${area} pain`) || normalized.includes(`pain in my ${area}`)) {
      painMentions.push(`${area} pain`);
    }
    if (normalized.includes(`${area} soreness`) || normalized.includes(`sore ${area}`)) {
      painMentions.push(`${area} soreness`);
    }
    if (
      normalized.includes(`${area} injury`) ||
      normalized.includes(`injured ${area}`) ||
      normalized.includes(`${area} rehab`)
    ) {
      injuries.push(`${area} issue`);
    }
  }

  return {
    injuries: [...new Set(injuries)],
    painMentions: [...new Set(painMentions)],
  };
}

export function parseGoalText(rawText: string): ParsedGoalProfile {
  const normalized = rawText.trim().toLowerCase();
  const { frequencyMin, frequencyMax } = parseFrequency(normalized);
  const preferredSplit = parseSplit(normalized);
  const sessionMinutes = parseSessionMinutes(normalized);
  const equipment = parseEquipment(normalized);
  const primaryGoals = parsePrimaryGoals(normalized);
  const focusAreas = parseFocusAreas(normalized);
  const likedExercises = parseLikedExercises(normalized);
  const dislikedExercises = parseDislikedExercises(normalized);
  const { injuries, painMentions } = parseInjuriesAndPain(normalized);

  return {
    rawText,
    frequencyMin,
    frequencyMax,
    preferredSplit,
    equipment,
    sessionMinutes,
    primaryGoals,
    focusAreas,
    likedExercises,
    dislikedExercises,
    injuries,
    painMentions,
  };
}
