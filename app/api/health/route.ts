import { NextResponse } from "next/server";

import { getLlmConfig } from "@/src/lib/llm";

export async function GET() {
  const llm = getLlmConfig();

  return NextResponse.json({
    status: "ok",
    service: "cloudcut",
    phase: "4-3d-campus",
    llm: {
      configured: llm !== null,
      provider: llm?.providerLabel ?? null,
      model: llm?.model ?? null,
    },
    timestamp: new Date().toISOString(),
  });
}