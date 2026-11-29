import { computeWeightedScorecard } from "@/lib/weighted-scoring";
import {
  buildRequirementsCoverage,
  coverageScore,
} from "@/lib/requirement-coverage";
import type { ComposerScores } from "@/src/agents/report-composer";
import type {
  ArchitectureVariant,
  CostEstimate,
  LogicalArchitecture,
  RequirementsModel,
  ReviewFinding,
} from "@/src/types";

export function mergeComposerVariantScores(
  composer: ComposerScores,
  variants: ArchitectureVariant[],
  costs: CostEstimate[],
  findingsByVariant: Record<string, ReviewFinding[]>,
  requirements: RequirementsModel,
  logical?: LogicalArchitecture,
): ComposerScores {
  const costByVariant = new Map(costs.map((c) => [c.variantId, c]));
  const byId = new Map(composer.variantScores.map((s) => [s.variantId, s]));

  const variantScores = variants.map((variant) => {
    const cost = costByVariant.get(variant.id);
    const findings = findingsByVariant[variant.id] ?? [];
    const coverageRows = buildRequirementsCoverage(requirements, variant, logical);
    const weighted = computeWeightedScorecard({
      variant,
      cost,
      findings,
      requirements,
      requirementsCoverageScore: coverageScore(coverageRows),
    });
    const existing = byId.get(variant.id);
    const coverage = existing?.requirementsCoverage ?? coverageRows;

    return {
      variantId: variant.id,
      requirementsCoverage: coverage,
      scorecard: weighted.scorecard,
    };
  });

  return { ...composer, variantScores };
}