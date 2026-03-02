import { NextResponse } from "next/server";
import { getAgentExecutionDescriptor } from "@/lib/api/agentService";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    app: "Overload Coach MVP",
    service: "agent-api",
    execution: getAgentExecutionDescriptor(),
  });
}
