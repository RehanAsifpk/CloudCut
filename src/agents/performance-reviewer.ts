import { completeJson } from "@/src/lib/llm/complete-json";
import { reviewerResponseSchema } from "@/src/schemas/agent-outputs";
import type {
  ArchitectureVariant,
  RequirementsModel,
  ReviewFinding,
} from "@/src/types";

import { SYSTEM_GUARDRAILS } from "./prompts/common";

export async function runPerformanceReviewer(
  variant: ArchitectureVariant,
  requirements: RequirementsModel,
): Promise<ReviewFinding[]> {
  const { data } = await completeJson({
    schema: reviewerResponseSchema,
    label: "performance_reviewer",
    system: `${SYSTEM_GUARDRAILS}\nYou are the Performance & Scalability Reviewer.`,
    user: `Return JSON { findings: ReviewFinding[] } about concurrency, spikes, latency, scaling, bottlenecks.
Reference affectedComponentIds from the variant. Use severity levels. blocksRecommendation only for critical workload mismatches.

REQUIREMENTS_MODEL:
${JSON.stringify(requirements, null, 2)}

ARCHITECTURE_VARIANT:
${JSON.stringify(variant, null, 2)}`,
  });

  return data.findings.map((f) => ({
    ...f,
    reviewer: "performance" as const,
  }));
}