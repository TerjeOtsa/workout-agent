import { BaseAgent } from "@/lib/agents/base";
import type { AnalyticsAgentInput, AnalyticsAgentOutput } from "@/lib/agents/contracts";

function average(values: number[]) {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export function summarizeAnalytics(input: AnalyticsAgentInput): AnalyticsAgentOutput {
  const adherenceValues = input.sessions.map((session) => session.adherenceScore ?? 0);
  const fatigueValues = input.sessions.map((session) => session.fatigueScore ?? 0);

  const firstWeight = input.bodyweight[0]?.weightKg ?? 0;
  const lastWeight = input.bodyweight[input.bodyweight.length - 1]?.weightKg ?? firstWeight;
  const bodyweightDelta = lastWeight - firstWeight;

  const adherenceTrend = average(adherenceValues);
  const fatigueTrend = average(fatigueValues);

  const summary = `Adherence avg ${(adherenceTrend * 100).toFixed(0)}%, fatigue avg ${fatigueTrend.toFixed(1)}, bodyweight change ${bodyweightDelta.toFixed(1)} kg.`;

  return {
    adherenceTrend,
    fatigueTrend,
    bodyweightDelta,
    summary,
  };
}

export class AnalyticsAgent extends BaseAgent<AnalyticsAgentInput, AnalyticsAgentOutput> {
  constructor() {
    super("AnalyticsAgent");
  }

  async execute(_userId: string, input: AnalyticsAgentInput): Promise<AnalyticsAgentOutput> {
    return summarizeAnalytics(input);
  }
}
