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

import {
  capSeverityByEvidence,
  sanitizeReviewFindings,
} from "@/lib/reviewer-finding-quality";

import { variantServiceFacts } from "@/src/providers/load-catalogue";

import { buildFallbackReviewFindings } from "./fallback-review-findings";
import { REVIEW_RUBRIC, SYSTEM_GUARDRAILS } from "./prompts/common";

export type ReviewLens = "performance" | "security_reliability" | "reliability";

export const REVIEW_LENS_ORDER: ReviewLens[] = [
  "performance",
  "security_reliability",
  "reliability",
];

const LENS_GUIDANCE: Record<ReviewLens, string> = {
  performance:
    "Focus on whether each service's limits fit the stated volumes: function timeouts vs job duration, cold starts vs latency target, DB connection limits under concurrency, third-party API rate limits, queue backlog at peak, and undersized SKUs.",
  security_reliability:
    "Focus on authentication, secrets for third-party APIs, public exposure of data stores, PII handling vs dataSensitivity, network exposure, and encryption at rest.",
  reliability:
    "Focus on retries, dead-lettering, idempotency, backups/restore, failover vs availabilityTarget, and recovery of scheduled or batch runs — distinguish missing configuration from missing services.",
};

function serviceFactsBlock(variants: ArchitectureVariant[]): string {
  return variants.map((v) => `${v.id}: ${variantServiceFacts(v)}`).join("\n");
}

async function runLensBatch(
  lens: ReviewLens,
  variants: ArchitectureVariant[],
  requirements: RequirementsModel,
  costs: CostEstimate[],
): Promise<Map<string, ReviewFinding[]>> {
  const costById = new Map(costs.map((c) => [c.variantId, c] as const));
  const fallback = () => {
    const map = new Map<string, ReviewFinding[]>();
    for (const variant of variants) {
      const all = buildFallbackReviewFindings(
        variant,
        requirements,
        costById.get(variant.id),
      );
      map.set(
        variant.id,
        all.filter((f) =>
          lens === "reliability"
            ? f.reviewer === "security_reliability" &&
              (f.title.toLowerCase().includes("reliab") ||
                f.title.toLowerCase().includes("fail"))
            : f.reviewer === lens,
        ),
      );
    }
    return map;
  };

  if (variants.length === 0) {
    return new Map();
  }

  if (variants.length === 1) {
    try {
      const variant = variants[0]!;
      const { data } = await completeJson({
        schema: combinedReviewFromLlmSchema,
        label: `reviewer_${lens}_${variant.id}`,
        system: `${SYSTEM_GUARDRAILS}\nYou are the ${lens} reviewer.`,
        user: `Return JSON { "findings": [...] }. EVERY finding MUST have reviewer "${lens}".
${LENS_GUIDANCE[lens]}
${REVIEW_RUBRIC}
Return findings: [] if no material, evidenced issue exists.

VARIANT:
${JSON.stringify(variant, null, 2)}

SERVICE_FACTS:
${serviceFactsBlock([variant])}

REQUIREMENTS:
${JSON.stringify(requirements, null, 2)}

COST:
${JSON.stringify(costById.get(variant.id), null, 2)}`,
      });
      return new Map([[variant.id, data.findings]]);
    } catch {
      return fallback();
    }
  }

  try {
    const { data } = await completeJson({
      schema: combinedReviewBatchFromLlmSchema,
      label: `reviewer_batch_${lens}`,
      maxTokens: 8000,
      system: `${SYSTEM_GUARDRAILS}\nYou are the ${lens} reviewer for all variants.`,
      user: `Return JSON { "reviews": [ { "variantId", "findings" } ] }.
Every finding reviewer MUST be "${lens}".
${LENS_GUIDANCE[lens]}
${REVIEW_RUBRIC}
Include one review entry per variant id below.

VARIANTS:
${JSON.stringify(variants, null, 2)}

SERVICE_FACTS (per variant id):
${serviceFactsBlock(variants)}

REQUIREMENTS:
${JSON.stringify(requirements, null, 2)}

COSTS:
${JSON.stringify(costs, null, 2)}`,
    });

    const map = new Map<string, ReviewFinding[]>();
    for (const row of data.reviews) {
      map.set(row.variantId, row.findings.filter((f) => f.reviewer === lens));
    }
    for (const variant of variants) {
      if (!map.has(variant.id)) {
        map.set(variant.id, []);
      }
    }
    return map;
  } catch {
    return fallback();
  }
}

function mergeFindingMaps(
  maps: Map<string, ReviewFinding[]>[],
): Map<string, ReviewFinding[]> {
  const out = new Map<string, ReviewFinding[]>();
  const variantIds = new Set<string>();
  for (const map of maps) {
    for (const id of map.keys()) {
      variantIds.add(id);
    }
  }
  for (const id of variantIds) {
    const merged: ReviewFinding[] = [];
    const seen = new Set<string>();
    for (const map of maps) {
      for (const f of map.get(id) ?? []) {
        const key = `${f.reviewer}:${f.title}`;
        if (seen.has(key)) {
          continue;
        }
        seen.add(key);
        merged.push(f);
      }
    }
    out.set(id, merged);
  }
  return out;
}

/** One LLM review pass (performance, security, or reliability) for all variants. */
export async function runReviewLensBatch(input: {
  lens: ReviewLens;
  variants: ArchitectureVariant[];
  requirements: RequirementsModel;
  costs: CostEstimate[];
}): Promise<Map<string, ReviewFinding[]>> {
  return runLensBatch(input.lens, input.variants, input.requirements, input.costs);
}

/** Runs parallel performance, security, and reliability LLM review passes. */
export async function runSpecializedReviewBoard(input: {
  variants: ArchitectureVariant[];
  requirements: RequirementsModel;
  costs: CostEstimate[];
}): Promise<Map<string, ReviewFinding[]>> {
  const [performance, security, reliability] = await Promise.all([
    runLensBatch("performance", input.variants, input.requirements, input.costs),
    runLensBatch(
      "security_reliability",
      input.variants,
      input.requirements,
      input.costs,
    ),
    runLensBatch("reliability", input.variants, input.requirements, input.costs),
  ]);
  const merged = mergeFindingMaps([performance, security, reliability]);

  const variantById = new Map(input.variants.map((v) => [v.id, v] as const));
  const polished = new Map<string, ReviewFinding[]>();
  for (const [variantId, findings] of merged.entries()) {
    const variant = variantById.get(variantId);
    if (!variant) {
      polished.set(variantId, findings);
      continue;
    }
    polished.set(
      variantId,
      capSeverityByEvidence(sanitizeReviewFindings(findings, variant)),
    );
  }
  return polished;
}