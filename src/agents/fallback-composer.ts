import type {
  ArchitectureVariant,
  CostEstimate,
  RequirementsModel,
  ReviewFinding,
} from "@/src/types";

import { pickRecommendedVariant } from "@/lib/pick-recommended-variant";
import {
  buildEvidenceBasedRecommendationRationale,
} from "@/lib/recommendation-reasoning";
import { computeWeightedScorecard } from "@/lib/weighted-scoring";
import {
  buildRequirementsCoverage,
  coverageScore,
} from "@/lib/requirement-coverage";
import type { LogicalArchitecture } from "@/src/types";

import type { ComposerScores } from "./report-composer";

export function buildVariantScoreEntry(
  variant: ArchitectureVariant,
  cost: CostEstimate | undefined,
  findings: ReviewFinding[],
  budget?: number,
  requirements?: RequirementsModel,
  logical?: LogicalArchitecture,
): ComposerScores["variantScores"][number] {
  const req =
    requirements ??
    ({
      constraints: { monthlyBudgetUsd: budget },
    } as RequirementsModel);

  const requirementsCoverage = buildRequirementsCoverage(req, variant, logical);
  const weighted = computeWeightedScorecard({
    variant,
    cost,
    findings,
    requirements: req,
    requirementsCoverageScore: coverageScore(requirementsCoverage),
  });

  return {
    variantId: variant.id,
    requirementsCoverage,
    scorecard: weighted.scorecard,
  };
}

export function buildFallbackComposerResult(
  requirements: RequirementsModel,
  variants: ArchitectureVariant[],
  costs: CostEstimate[],
  findingsByVariant: Record<string, ReviewFinding[]>,
): ComposerScores {
  const budget = requirements.constraints.monthlyBudgetUsd;
  const variantScores = variants.map((variant) => {
    const cost = costs.find((c) => c.variantId === variant.id);
    const findings = findingsByVariant[variant.id] ?? [];
    return buildVariantScoreEntry(
      variant,
      cost,
      findings,
      budget,
      requirements,
      undefined,
    );
  });

  const pick = pickRecommendedVariant({
    variants,
    costs,
    findingsByVariant,
    requirements,
  });

  const winnerCost = costs.find((c) => c.variantId === pick.variantId);
  const overBudget =
    budget !== undefined &&
    winnerCost?.totalMonthlyExpectedUsd !== undefined &&
    winnerCost.totalMonthlyExpectedUsd > budget * 1.05;

  const evidenceRationale = buildEvidenceBasedRecommendationRationale({
    requirements,
    variants,
    costs,
    findingsByVariant,
    winnerId: pick.variantId,
    runnerUpId: pick.runnerUpId,
    scoreGap: pick.scoreGap,
  });

  const budgetNote =
    overBudget && winnerCost?.totalMonthlyExpectedUsd !== undefined
      ? `Indicative cost ~$${winnerCost.totalMonthlyExpectedUsd.toFixed(0)}/mo still exceeds the stated $${budget}/mo budget — treat this as comparative guidance until scope changes.\n\n`
      : "";

  return {
    recommendedVariantId: pick.variantId,
    recommendationRationale: `${budgetNote}${evidenceRationale}`.trim(),
    crossVariantRisks: [
      "Indicative pricing may omit taxes, data transfer spikes, and third-party fees.",
      ...(budget !== undefined
        ? [`Target budget is ${budget} USD/mo; validate estimates against live usage.`]
        : []),
    ],
    implementationRoadmap: [
      {
        phase: "Phase 1 — Foundation",
        tasks: [
          "Provision identity, networking, and core data stores",
          "Deploy API and required integrations from requirements",
        ],
      },
      {
        phase: "Phase 2 — Workload hardening",
        tasks: [
          "Enable background processing, queues, and observability per architecture",
          "Validate autoscaling, retries, and secrets handling against stated volume",
        ],
      },
    ],
    variantScores,
  };
}