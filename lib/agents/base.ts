import { AgentStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isAgentOrchestrationEnabled } from "@/lib/agents/runtime";

function shouldLogAgentRuns() {
  return isAgentOrchestrationEnabled() && process.env.AGENT_RUN_LOGS === "true";
}

function safeJson(value: unknown) {
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return { note: "serialization_failed" };
  }
}

export abstract class BaseAgent<TInput, TOutput> {
  constructor(public readonly name: string) {}

  abstract execute(userId: string, input: TInput): Promise<TOutput>;

  async run(userId: string, input: TInput): Promise<TOutput> {
    try {
      const output = await this.execute(userId, input);
      if (shouldLogAgentRuns()) {
        void prisma.agentRunLog
          .create({
            data: {
              userId,
              agentName: this.name,
              input: safeJson(input) as object,
              output: safeJson(output) as object,
              status: AgentStatus.SUCCESS,
            },
          })
          .catch(() => {});
      }
      return output;
    } catch (error) {
      if (shouldLogAgentRuns()) {
        void prisma.agentRunLog
          .create({
            data: {
              userId,
              agentName: this.name,
              input: safeJson(input) as object,
              status: AgentStatus.ERROR,
              error: error instanceof Error ? error.message : "Unknown agent error",
            },
          })
          .catch(() => {});
      }
      throw error;
    }
  }
}
