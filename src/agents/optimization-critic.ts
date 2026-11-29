import { completeJson } from "@/src/lib/llm/complete-json";
import { criticFromLlmSchema } from "@/src/schemas/coerce-review-findings";
import type {
  ArchitectureVariant,
  CostEstimate,
  RequirementsModel,
  ReviewFinding,
} from "@/src/types";

import { variantServiceFacts } from "@/src/providers/load-catalogue";

import { buildFallbackCriticResult } from "./fallback-critic";
import { SYSTEM_GUARDRAILS } from "./prompts/common";

const CRITIC_SHAPE = `{
  "findings": [
    {
      "title": "specific weak decision, naming the variant and service",
      "description": "why it is wrong for THIS workload, with the number or catalogue fact",
      "severity": "low|medium|high",
      "affectedComponentIds": ["<component id>"],
      "recommendation": "the concrete change"
    }
  ],
  "needsRevision": boolean,
  "revisionSummary": "string",
  "targetVariantIds": ["<variant id>"]
}`;

const REVISABLE_FIXES = `Automated revisions can: add a durable queue with dead-lettering in front of workers; configure dead-letter/retry on an existing queue;
configure worker retry and queue-depth autoscaling; add a managed secrets store; add monitoring/alerting; enable database multi-AZ/zone redundancy;
downsize an over-provisioned SKU to the cost-conscious tier. Request a revision only for issues one of these fixes addresses.`;

type CriticInput = {
  requirements: RequirementsModel;
  variants: ArchitectureVariant[];
  costs: CostEstimate[];
  priorFindings: ReviewFinding[];
};

export type CriticResult = {
  findings: ReviewFinding[];
  needsRevision: boolean;
  revisionSummary?: string;
  targetVariantIds: string[];
};

export async function runOptimizationCritic(
  input: CriticInput,
): Promise<CriticResult> {
  try {
    const { data } = await completeJson({
      schema: criticFromLlmSchema,
      label: "optimization_critic",
      system: `${SYSTEM_GUARDRAILS}\nYou are the Optimization Critic. Challenge weak choices using evidence.`,
      user: `Return JSON with findings (array), needsRevision (boolean), revisionSummary, targetVariantIds.
Each finding must include title, description, severity, recommendation (reviewer is assigned server-side).

OUTPUT SHAPE:
${CRITIC_SHAPE}

Challenge, with evidence:
- services chosen against their catalogue avoidWhen/limits, or always-on capacity for low/unknown volume;
- variants that are near-duplicates of each other (same compute, data and messaging choices);
- cost lines that dominate the total without a requirement that justifies them, or estimates far from the budget;
- required capabilities (REQUIREMENTS_MODEL flags) no component provides;
- prior findings that are unresolved.
Do not restate prior findings verbatim; add only what they missed. Return an empty findings array if the designs are sound.
${REVISABLE_FIXES}
needsRevision true only when such a targeted fix is warranted; up to two revision rounds run, each re-reviewed.

REQUIREMENTS_MODEL:
${JSON.stringify(input.requirements, null, 2)}

VARIANTS:
${JSON.stringify(input.variants, null, 2)}

COST_ESTIMATES (official list prices × derived usage):
${JSON.stringify(
  input.costs.map((c) => ({
    variantId: c.variantId,
    totalMonthlyExpectedUsd: c.totalMonthlyExpectedUsd,
    lines: c.components.map((l) => ({ componentId: l.componentId, service: l.serviceName, usd: l.monthlyExpectedUsd, formula: l.formulaDescription })),
  })),
  null,
  2,
)}

SERVICE_FACTS (per variant id):
${input.variants.map((v) => `${v.id}: ${variantServiceFacts(v)}`).join("\n")}

PRIOR_REVIEW_FINDINGS:
${JSON.stringify(input.priorFindings, null, 2)}`,
    });

    return {
      findings: data.findings,
      needsRevision: data.needsRevision,
      revisionSummary: data.revisionSummary,
      targetVariantIds: data.targetVariantIds ?? [],
    };
  } catch {
    return buildFallbackCriticResult(
      input.requirements,
      input.variants,
      input.costs,
      input.priorFindings,
    );
  }
}