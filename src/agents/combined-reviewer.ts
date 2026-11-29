import { completeJson } from "@/src/lib/llm/complete-json";
import {
  combinedReviewBatchFromLlmSchema,
  combinedReviewFromLlmSchema,
} from "@/src/schemas/coerce-review-findings";
import type {
  ArchitectureVariant,
  CostEstimate,
  RequirementsModel,
  ReviewFinding,
} from "@/src/types";

import { variantServiceFacts } from "@/src/providers/load-catalogue";

import { buildFallbackReviewFindings } from "./fallback-review-findings";
import { REVIEW_RUBRIC, SYSTEM_GUARDRAILS } from "./prompts/common";

const FINDING_SHAPE = `{
  "findings": [
    {
      "reviewer": "performance|security_reliability|reliability",
      "severity": "low|medium|high|critical",
      "title": "specific risk naming the service",
      "description": "what fails, when, and for which stated requirement",
      "affectedComponentIds": ["<component id>"],
      "evidenceOrReasoning": "catalogue limit / configuration value / requirement that proves it",
      "recommendation": "concrete setting or service change",
      "blocksRecommendation": false
    }
  ]
}`;

export async function runCombinedReviewer(
  variant: ArchitectureVariant,
  requirements: RequirementsModel,
  cost?: CostEstimate,
): Promise<ReviewFinding[]> {
  try {
    const { data } = await completeJson({
      schema: combinedReviewFromLlmSchema,
      label: `combined_reviewer_${variant.id}`,
      system: `${SYSTEM_GUARDRAILS}\nYou are the Performance, Security, and Reliability review board combined.`,
      user: `Return JSON with ROOT KEY "findings". Each item MUST include ALL fields:
reviewer (performance | security_reliability | reliability), severity, title, description, affectedComponentIds, evidenceOrReasoning, recommendation, blocksRecommendation (boolean).
${REVIEW_RUBRIC}
This is a re-review after a revision: check whether earlier issues are now resolved by the variant's components and configuration, and do not repeat resolved ones.

OUTPUT SHAPE:
${FINDING_SHAPE}

REQUIREMENTS_MODEL:
${JSON.stringify(requirements, null, 2)}

ARCHITECTURE_VARIANT:
${JSON.stringify(variant, null, 2)}

SERVICE_FACTS:
${variantServiceFacts(variant)}

COST_ESTIMATE:
${JSON.stringify(cost ? { totalMonthlyExpectedUsd: cost.totalMonthlyExpectedUsd, lines: cost.components.map((c) => ({ componentId: c.componentId, service: c.serviceName, usd: c.monthlyExpectedUsd })) } : null)}`,
    });

    if (data.findings.length > 0) {
      return data.findings;
    }
  } catch {
    // Use deterministic fallback below.
  }

  return buildFallbackReviewFindings(variant, requirements, cost);
}

export async function runCombinedReviewBatch(
  variants: ArchitectureVariant[],
  requirements: RequirementsModel,
  costs: CostEstimate[],
): Promise<Map<string, ReviewFinding[]>> {
  const costById = new Map(costs.map((c) => [c.variantId, c] as const));

  const fallbackAll = () => {
    const map = new Map<string, ReviewFinding[]>();
    for (const variant of variants) {
      map.set(
        variant.id,
        buildFallbackReviewFindings(
          variant,
          requirements,
          costById.get(variant.id),
        ),
      );
    }
    return map;
  };

  if (variants.length === 0) {
    return new Map();
  }

  if (variants.length === 1) {
    const only = variants[0]!;
    const findings = await runCombinedReviewer(
      only,
      requirements,
      costById.get(only.id),
    );
    return new Map([[only.id, findings]]);
  }

  try {
    const { data } = await completeJson({
      schema: combinedReviewBatchFromLlmSchema,
      label: "combined_reviewer_batch",
      maxTokens: 12_000,
      system: `${SYSTEM_GUARDRAILS}\nYou review ALL variants in one response.`,
      user: `Return JSON { "reviews": [ { "variantId": string, "findings": ReviewFinding[] } ] }.
Include one entry per variant id below. Each finding MUST include reviewer, severity, title, description, affectedComponentIds, evidenceOrReasoning, recommendation, blocksRecommendation.
${REVIEW_RUBRIC}

VARIANTS:
${JSON.stringify(variants, null, 2)}

SERVICE_FACTS (per variant id):
${variants.map((v) => `${v.id}: ${variantServiceFacts(v)}`).join("\n")}

REQUIREMENTS_MODEL:
${JSON.stringify(requirements, null, 2)}

COST_ESTIMATES:
${JSON.stringify(costs, null, 2)}`,
    });

    const map = new Map<string, ReviewFinding[]>();
    for (const row of data.reviews) {
      map.set(
        row.variantId,
        row.findings.length > 0
          ? row.findings
          : buildFallbackReviewFindings(
              variants.find((v) => v.id === row.variantId) ?? variants[0]!,
              requirements,
              costById.get(row.variantId),
            ),
      );
    }

    for (const variant of variants) {
      if (!map.has(variant.id) || (map.get(variant.id)?.length ?? 0) === 0) {
        map.set(
          variant.id,
          buildFallbackReviewFindings(
            variant,
            requirements,
            costById.get(variant.id),
          ),
        );
      }
    }

    return map;
  } catch {
    return fallbackAll();
  }
}