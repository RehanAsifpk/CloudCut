import { completeJson } from "@/src/lib/llm/complete-json";
import { composerFromLlmSchema } from "@/src/schemas/coerce-composer";
import { composerResponseSchema } from "@/src/schemas/agent-outputs";
import type { z } from "zod";
import { buildFallbackComposerResult } from "./fallback-composer";
import type {
  ArchitectureVariant,
  CostEstimate,
  RequirementsModel,
  ReviewFinding,
} from "@/src/types";

import { SYSTEM_GUARDRAILS } from "./prompts/common";

export type ComposerScores = z.infer<typeof composerResponseSchema>;

type ComposerInput = {
  requirements: RequirementsModel;
  variants: ArchitectureVariant[];
  costs: CostEstimate[];
  findingsByVariant: Record<string, ReviewFinding[]>;
  /** Deterministic winner — composer writes narrative only. */
  recommendedVariantId: string;
  selectionReason: string;
};

export async function runReportComposer(
  input: ComposerInput,
): Promise<ComposerScores> {
  const budget = input.requirements.constraints.monthlyBudgetUsd;
  try {
    const { data } = await completeJson({
      schema: composerFromLlmSchema,
      label: "report_composer",
      maxTokens: 12_000,
      system: `${SYSTEM_GUARDRAILS}\nYou are the Decision & Report Composer. Never pick winner on cost alone.
The recommended variant id is pre-selected — write narrative only; do not change the winner.
Differentiate variants: overall scores should not all be identical unless architectures are truly equivalent.
Reference concrete services from each variant's components in scorecard explanations.
Never invent provider or ecosystem preferences the user did not state.
Do not claim scalability without naming the mechanism (queue, autoscale, serverless, containers, etc.).
If scores are within ~3 points, explain trade-offs and uncertainty — a one-point margin is not decisive.
If blocking findings remain on the winner, state that the recommendation is conditional.
Explain the winner by the workload facts (stated volumes, processing pattern, budget, availability target) and the specific services that serve them.
Unknown workload values are uncertainties to disclose, not facts.`,
      user: `Return JSON with recommendedVariantId, recommendationRationale, crossVariantRisks,
implementationRoadmap, variantScores for EACH variant id listed below (one entry per id — required).
You MUST set recommendedVariantId to "${input.recommendedVariantId}" (pre-selected by weighted scoring).
Write recommendationRationale (2–4 short paragraphs): workload fit, requirement coverage, indicative cost/confidence,
reliability/security themes from findings, operational complexity, and unresolved assumptions.
Explain why alternatives were not chosen using evidence — not "higher score" alone.
Do NOT pick solely on lowest cost. Scorecard numbers are supplied separately — you may echo them but they will be overwritten.
Each scorecard must include cost, performance, reliability, security, operationalSimplicity, overall (0-100), explanation.

PRESELECTED WINNER: ${input.recommendedVariantId}
SELECTION_REASON: ${input.selectionReason}

REQUIREMENTS_MODEL:
${JSON.stringify(input.requirements, null, 2)}

VARIANTS:
${JSON.stringify(input.variants, null, 2)}

COST_ESTIMATES (official list prices × derived usage; quote these numbers, do not compute new ones):
${JSON.stringify(
  input.costs.map((c) => ({
    variantId: c.variantId,
    expectedUsd: c.totalMonthlyExpectedUsd,
    rangeUsd: [c.totalMonthlyLowUsd, c.totalMonthlyHighUsd],
    quality: c.estimateQuality,
    lines: c.components.map((l) => ({ service: l.serviceName, usd: l.monthlyExpectedUsd })),
  })),
  null,
  2,
)}

FINDINGS_BY_VARIANT:
${JSON.stringify(input.findingsByVariant, null, 2)}

USER_BUDGET_USD: ${budget ?? "not specified"}`,
    });

    return data;
  } catch {
    return buildFallbackComposerResult(
      input.requirements,
      input.variants,
      input.costs,
      input.findingsByVariant,
    );
  }
}