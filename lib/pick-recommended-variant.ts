import { buildRequirementsCoverage, coverageScore } from "@/lib/requirement-coverage";
import { computeWeightedScorecard } from "@/lib/weighted-scoring";
import type {
  ArchitectureVariant,
  CostEstimate,
  LogicalArchitecture,
  ReviewFinding,
  RequirementsModel,
} from "@/src/types";

export function pickRecommendedVariant(input: {
  variants: ArchitectureVariant[];
  costs: CostEstimate[];
  findingsByVariant: Record<string, ReviewFinding[]>;
  requirements: RequirementsModel;
  logical?: LogicalArchitecture;
}): {
  variantId: string;
  reason: string;
  runnerUpId?: string;
  scoreGap?: number;
  winnerBlockers: number;
  winnerOverall: number;
} {
  const costBy = new Map(input.costs.map((c) => [c.variantId, c]));

  const ranked = input.variants
    .map((variant) => {
      const findings = input.findingsByVariant[variant.id] ?? [];
      const blockers = findings.filter((f) => f.blocksRecommendation).length;
      const weighted = computeWeightedScorecard({
        variant,
        cost: costBy.get(variant.id),
        findings,
        requirements: input.requirements,
        requirementsCoverageScore: coverageScore(
          buildRequirementsCoverage(input.requirements, variant, input.logical),
        ),
      });
      return {
        variant,
        blockers,
        overall: weighted.scorecard.overall,
        cost: costBy.get(variant.id)?.totalMonthlyExpectedUsd,
      };
    })
    .sort((a, b) => {
      if (a.blockers !== b.blockers) {
        return a.blockers - b.blockers;
      }
      return b.overall - a.overall;
    });

  const winner = ranked[0];
  const runnerUp = ranked[1];
  if (!winner) {
    return {
      variantId: input.variants[0]?.id ?? "unknown",
      reason: "No variants.",
      winnerBlockers: 0,
      winnerOverall: 0,
    };
  }

  const scoreGap =
    runnerUp !== undefined ? winner.overall - runnerUp.overall : undefined;

  const budget = input.requirements.constraints.monthlyBudgetUsd;
  const costNote =
    budget !== undefined && winner.cost !== undefined
      ? winner.cost <= budget
        ? `within $${budget}/mo budget`
        : `~$${winner.cost.toFixed(0)}/mo vs $${budget}/mo budget`
      : winner.cost !== undefined
        ? `~$${winner.cost.toFixed(0)}/mo indicative`
        : "indicative cost unknown";

  const closeCall =
    scoreGap !== undefined && scoreGap <= 3 && runnerUp
      ? ` Close call vs ${runnerUp.variant.name} (Δ ${scoreGap.toFixed(1)} overall points).`
      : "";

  return {
    variantId: winner.variant.id,
    reason: `Selected ${winner.variant.name} (${winner.variant.strategy}) with weighted score ${winner.overall} and ${costNote}; ${winner.blockers} blocking finding(s) on this variant.${closeCall}`,
    runnerUpId: runnerUp?.variant.id,
    scoreGap,
    winnerBlockers: winner.blockers,
    winnerOverall: winner.overall,
  };
}