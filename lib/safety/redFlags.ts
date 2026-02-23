const RED_FLAG_PATTERNS = [
  { key: "numbness", pattern: /\bnumb(ness)?\b/i },
  { key: "loss_of_strength", pattern: /loss of strength|sudden weakness/i },
  { key: "saddle_anesthesia", pattern: /saddle anesthesia|groin numbness/i },
  { key: "fever", pattern: /\bfever\b/i },
  { key: "weight_loss", pattern: /unexplained weight loss/i },
  { key: "sudden_severe_pain", pattern: /sudden severe pain|worst pain/i },
  { key: "chest_pain", pattern: /chest pain/i },
  { key: "shortness_of_breath", pattern: /shortness of breath|can't breathe/i },
  { key: "post_trauma", pattern: /after (a )?(fall|crash|accident|trauma)/i },
];

export function detectRedFlags(input: string) {
  const hits = RED_FLAG_PATTERNS.filter((item) => item.pattern.test(input)).map((item) => item.key);
  return Array.from(new Set(hits));
}

export function buildEscalationMessage(flags: string[]) {
  if (flags.length === 0) {
    return null;
  }
  return "Stop training and seek immediate medical care. This app cannot diagnose conditions, and these symptoms warrant evaluation by a licensed clinician.";
}
