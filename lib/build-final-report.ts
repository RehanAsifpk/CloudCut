import type { ComposerScores } from "@/src/agents/report-composer";
import { buildVariantScoreEntry } from "@/src/agents/fallback-composer";
import { buildDataWorkloadAnalysis } from "@/lib/data-workload-report";
import { buildExecutiveSummary } from "@/lib/build-executive-summary";
import { buildBudgetFeasibility } from "@/lib/budget-feasibility";
import { buildPricingAssumptionLines } from "@/lib/pricing-assumption-lines";
import { buildProviderComparison } from "@/lib/provider-comparison";
import { dedupeNearDuplicates } from "@/lib/dedupe-strings";
import {
  buildCrossVariantRisks,
  dedupeCrossVariantRisks,
} from "@/lib/normalize-cross-variant-risks";
import { isAnsweredByProfile } from "@/lib/workload-reconcile";
import { deriveScoreWeights } from "@/lib/weighted-scoring";
import { sanitizeRecommendationRationale } from "@/lib/sanitize-recommendation-rationale";
import { mergeRecommendationRationale } from "@/lib/recommendation-reasoning";
import type { RevisionEntry } from "@/lib/architecture-revision";
import type {
  ArchitectureVariant,
  CostEstimate,
  FinalArchitectureReport,
  LogicalArchitecture,
  RequirementsModel,
  ReviewFinding,
} from "@/src/types";

export type VariantBundle = {
  architecture: ArchitectureVariant;
  cost: CostEstimate;
  findings: ReviewFinding[];
};

export function buildFinalArchitectureReport(input: {
  sessionId: string;
  requirements: RequirementsModel;
  logical: LogicalArchitecture;
  bundles: VariantBundle[];
  composer: ComposerScores;
  recommendationRationale: string;
  revisionLog?: FinalArchitectureReport["revisionLog"];
  architectureRevisionEntries?: RevisionEntry[];
  revisionCount: number;
  globalCriticTitles: string[];
  disclaimer: string;
}): FinalArchitectureReport {
  const findingsByVariant = Object.fromEntries(
    input.bundles.map((b) => [b.architecture.id, b.findings]),
  );
  const report: FinalArchitectureReport = {
    sessionId: input.sessionId,
    generatedAt: new Date().toISOString(),
    projectSummary: input.requirements.projectSummary,
    requirements: input.requirements,
    recommendedVariantId: input.composer.recommendedVariantId,
    recommendationRationale: input.recommendationRationale,
    variants: input.bundles.map((bundle) => {
      const scored = input.composer.variantScores.find(
        (s) => s.variantId === bundle.architecture.id,
      );
      const fallbackScore = buildVariantScoreEntry(
        bundle.architecture,
        bundle.cost,
        bundle.findings,
        input.requirements.constraints.monthlyBudgetUsd,
        input.requirements,
        input.logical,
      );
      return {
        architecture: bundle.architecture,
        cost: bundle.cost,
        findings: bundle.findings,
        requirementsCoverage:
          scored?.requirementsCoverage ?? fallbackScore.requirementsCoverage,
        scorecard: scored?.scorecard ?? fallbackScore.scorecard,
      };
    }),
    crossVariantRisks: dedupeCrossVariantRisks(
      buildCrossVariantRisks({
        variants: input.bundles.map((b) => b.architecture),
        findingsByVariant,
        composerRisks: [
          ...input.composer.crossVariantRisks,
          ...input.globalCriticTitles.map((line) => {
            const colon = line.indexOf(":");
            if (colon > 0) {
              return {
                title: line.slice(0, colon).trim(),
                description: line.slice(colon + 1).trim(),
                severity: "medium",
                recommendation: "Address critic feedback before production rollout.",
                sources: ["critic"],
              };
            }
            return line;
          }),
        ],
      }),
    ),
    assumptions: dedupeNearDuplicates(input.requirements.assumptions),
    unresolvedQuestions: dedupeNearDuplicates([
      ...input.requirements.unknowns,
      ...input.logical.unresolvedDesignQuestions,
    ]).filter((q) => !isAnsweredByProfile(q, input.requirements.workloadProfile)),
    implementationRoadmap: input.composer.implementationRoadmap,
    disclaimer: input.disclaimer,
    logicalArchitecture: input.logical,
    executiveSummary: buildExecutiveSummary({
      requirements: input.requirements,
      recommendedVariantId: input.composer.recommendedVariantId,
      variants: input.bundles.map((b) => b.architecture),
      costs: input.bundles.map((b) => b.cost),
      rationale: input.recommendationRationale,
      feasibility: (() => {
        const w = input.bundles.find(
          (b) => b.architecture.id === input.composer.recommendedVariantId,
        );
        return w ? buildBudgetFeasibility(w.architecture, w.cost, input.requirements) : undefined;
      })(),
    }),
    scoringWeights: deriveScoreWeights(input.requirements),
    revisionLog: input.revisionLog?.length ? input.revisionLog : undefined,
    architectureRevisionEntries:
      input.architectureRevisionEntries && input.architectureRevisionEntries.length > 0
        ? input.architectureRevisionEntries
        : undefined,
    revisionSummary:
      input.revisionCount > 0
        ? {
            roundsExecuted: input.revisionCount,
            findingsAddressed: (input.architectureRevisionEntries ?? []).filter(
              (e) => e.status === "addressed",
            ).length,
            findingsPartiallyAddressed: (input.architectureRevisionEntries ?? []).filter(
              (e) => e.status === "partial",
            ).length,
            findingsUnresolved: (input.architectureRevisionEntries ?? []).filter(
              (e) => e.status === "unresolved",
            ).length,
          }
        : undefined,
    pricingAssumptions: buildPricingAssumptionLines(input.requirements),
    dataWorkloadAnalysis: buildDataWorkloadAnalysis(input.requirements),
  };
  report.budgetFeasibility = report.variants.map((v) =>
    buildBudgetFeasibility(v.architecture, v.cost, input.requirements),
  );
  report.providerComparison = buildProviderComparison(
    report.variants.map((v) => ({
      variant: v.architecture,
      cost: v.cost,
      overall: v.scorecard.overall,
    })),
    input.requirements,
    report.recommendedVariantId,
  );
  return report;
}

export function sanitizeReportRationale(
  requirements: RequirementsModel,
  bundles: VariantBundle[],
  composer: ComposerScores,
  evidenceRationale: string,
): string {
  const winner = bundles.find((b) => b.architecture.id === composer.recommendedVariantId)?.architecture;
  return sanitizeRecommendationRationale(
    mergeRecommendationRationale(composer.recommendationRationale, evidenceRationale),
    requirements,
    winner,
  );
}