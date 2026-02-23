import { BaseAgent } from "@/lib/agents/base";
import type { PainSafetyAgentInput, PainSafetyAgentOutput } from "@/lib/agents/contracts";
import { buildEscalationMessage, detectRedFlags } from "@/lib/safety/redFlags";

function buildModifications(input: PainSafetyAgentInput) {
  const modifications = [
    "Reduce load by 10-20% for the affected movement pattern.",
    "Reduce range of motion and avoid pain-provoking end ranges.",
    "Use slower tempo (3-0-3) or isometric alternatives.",
    "Increase rest and consider a deload week.",
  ];

  if (input.exerciseName) {
    modifications.push(`Swap ${input.exerciseName} for a similar pattern that is pain-tolerable.`);
  }

  if (input.severity >= 6) {
    modifications.push("Stop that exercise for this session and move to gentle alternatives.");
  }

  return modifications;
}

export function evaluatePainSafety(input: PainSafetyAgentInput): PainSafetyAgentOutput {
  const combinedText = `${input.location} ${input.symptomText}`;
  const redFlags = detectRedFlags(combinedText);
  const shouldEscalate = redFlags.length > 0;

  if (shouldEscalate) {
    return {
      redFlags,
      shouldEscalate: true,
      guidance:
        buildEscalationMessage(redFlags) ??
        "Stop training and seek medical evaluation by a licensed clinician.",
      modifications: [],
    };
  }

  const severityBand =
    input.severity <= 2
      ? "Mild symptoms reported."
      : input.severity <= 5
        ? "Moderate symptoms reported."
        : "High symptoms reported.";

  return {
    redFlags,
    shouldEscalate: false,
    guidance: `${severityBand} This app cannot diagnose; monitor symptoms and seek clinician evaluation if symptoms worsen or persist.`,
    modifications: buildModifications(input),
  };
}

export class PainSafetyAgent extends BaseAgent<PainSafetyAgentInput, PainSafetyAgentOutput> {
  constructor() {
    super("PainSafetyAgent");
  }

  async execute(_userId: string, input: PainSafetyAgentInput): Promise<PainSafetyAgentOutput> {
    return evaluatePainSafety(input);
  }
}
