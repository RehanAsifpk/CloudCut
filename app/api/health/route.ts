import { NextResponse } from "next/server";

import { parseCostEstimatorMaxSteps } from "@/lib/cost-estimator-limits";
import { parseDesignChunkMode } from "@/lib/design-chunk-mode";
import { parseReviewChunkMode } from "@/lib/review-chunk-mode";
import { getLlmConfig } from "@/src/lib/llm";
import { getLlmConcurrencyLimit } from "@/src/lib/llm/request-slot";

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
      maxConcurrency: getLlmConcurrencyLimit(),
    },
    review: {
      chunkMode: parseReviewChunkMode(),
      lensesPerReviewPass: 3,
    },
    design: {
      chunkMode: parseDesignChunkMode(),
    },
    cost: {
      estimatorMaxSteps: parseCostEstimatorMaxSteps(),
    },
    timestamp: new Date().toISOString(),
  });
}