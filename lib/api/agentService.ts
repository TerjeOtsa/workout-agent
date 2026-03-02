import { randomUUID } from "node:crypto";
import type { User } from "@prisma/client";
import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { consumeAgentApiRateLimit } from "@/lib/agentApiRateLimit";
import { isAgentOrchestrationEnabled, shouldUseLlmRefinement } from "@/lib/agents/runtime";
import { getClientIp, isTrustedOrigin } from "@/lib/requestSecurity";

type AgentExecutionDescriptor = {
  mode: "hybrid_ai" | "deterministic";
  provider: "NVIDIA" | "OpenAI" | "Local";
  orchestrationEnabled: boolean;
  llmRefinementEnabled: boolean;
  fallbackLikely: boolean;
};

type AgentRouteContext<TInput> = {
  request: Request;
  user: User;
  input: TInput;
  requestId: string;
  clientIp: string;
};

type AgentRouteConfig<TInput, TOutput> = {
  request: Request;
  routeKey: string;
  parseInput?: (request: Request) => Promise<TInput>;
  requireTrustedOrigin?: boolean;
  handler: (context: AgentRouteContext<TInput>) => Promise<TOutput>;
};

export function parseJsonBody<TInput>(schema: ZodType<TInput>) {
  return async (request: Request) => schema.parse(await request.json());
}

export function parseSearchParams<TInput>(schema: ZodType<TInput>) {
  return async (request: Request) => {
    const url = new URL(request.url);
    return schema.parse(Object.fromEntries(url.searchParams.entries()));
  };
}

function getProviderLabel(): AgentExecutionDescriptor["provider"] {
  const provider = (process.env.LLM_PROVIDER ?? "mock").toLowerCase();
  if (provider === "nvidia") {
    return "NVIDIA";
  }
  if (provider === "openai") {
    return "OpenAI";
  }
  return "Local";
}

export function getAgentExecutionDescriptor(): AgentExecutionDescriptor {
  const orchestrationEnabled = isAgentOrchestrationEnabled();
  const llmRefinementEnabled = shouldUseLlmRefinement();

  return {
    mode: llmRefinementEnabled ? "hybrid_ai" : "deterministic",
    provider: llmRefinementEnabled ? getProviderLabel() : "Local",
    orchestrationEnabled,
    llmRefinementEnabled,
    fallbackLikely: !llmRefinementEnabled,
  };
}

function jsonError(
  requestId: string,
  status: number,
  code: string,
  message: string,
  details?: unknown,
  startedAt?: number,
) {
  return NextResponse.json(
    {
      ok: false,
      requestId,
      execution: getAgentExecutionDescriptor(),
      tookMs: startedAt ? Date.now() - startedAt : 0,
      error: {
        code,
        message,
        details,
      },
    },
    { status },
  );
}

export async function handleAgentRoute<TInput = undefined, TOutput = unknown>({
  request,
  routeKey,
  parseInput,
  requireTrustedOrigin = true,
  handler,
}: AgentRouteConfig<TInput, TOutput>) {
  const startedAt = Date.now();
  const requestId = randomUUID();
  const clientIp = getClientIp(request);

  try {
    if (requireTrustedOrigin && request.method !== "GET" && !isTrustedOrigin(request)) {
      return jsonError(requestId, 403, "FORBIDDEN_ORIGIN", "Request origin is not allowed.", undefined, startedAt);
    }

    const user = await getCurrentUser();
    if (!user || !user.loginEnabled) {
      return jsonError(requestId, 401, "UNAUTHORIZED", "Authentication required.", undefined, startedAt);
    }

    const limit = consumeAgentApiRateLimit(`${routeKey}:${user.id}:${clientIp}`);
    if (!limit.allowed) {
      return jsonError(
        requestId,
        429,
        "RATE_LIMITED",
        `Too many requests to ${routeKey}. Try again shortly.`,
        {
          retryAfterMs: limit.retryAfterMs,
          limit: limit.limit,
          remaining: limit.remaining,
        },
        startedAt,
      );
    }

    const input = parseInput ? await parseInput(request) : (undefined as TInput);
    const data = await handler({
      request,
      user,
      input,
      requestId,
      clientIp,
    });

    return NextResponse.json({
      ok: true,
      requestId,
      execution: getAgentExecutionDescriptor(),
      tookMs: Date.now() - startedAt,
      data,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return jsonError(
        requestId,
        400,
        "INVALID_REQUEST",
        "Request validation failed.",
        error.flatten(),
        startedAt,
      );
    }

    return jsonError(
      requestId,
      500,
      "INTERNAL_ERROR",
      error instanceof Error ? error.message : "Unexpected server error.",
      undefined,
      startedAt,
    );
  }
}
