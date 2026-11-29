import type {
  ArchitectureVariant,
  CostEstimate,
  RequirementsModel,
  ReviewFinding,
} from "@/src/types";

export type ScoreWeights = {
  cost: number;
  performance: number;
  reliability: number;
  security: number;
  operationalSimplicity: number;
  requirementCoverage: number;
};

export function deriveScoreWeights(
  requirements: RequirementsModel,
): ScoreWeights {
  const budget = requirements.constraints?.monthlyBudgetUsd;
  const tightBudget = budget !== undefined && budget <= 400;
  const highSensitivity =
    requirements.workload?.dataSensitivity === "high" ||
    (requirements.constraints?.complianceRequirements?.length ?? 0) > 0;
  const heavyJobs = requirements.requirements?.backgroundJobs ?? false;
  const bursty = requirements.workload?.trafficPattern === "bursty";

  if (tightBudget) {
    return {
      cost: 0.28,
      performance: 0.14,
      reliability: 0.14,
      security: highSensitivity ? 0.18 : 0.12,
      operationalSimplicity: 0.16,
      requirementCoverage: 0.16,
    };
  }
  if (heavyJobs || bursty) {
    return {
      cost: 0.16,
      performance: 0.22,
      reliability: 0.2,
      security: highSensitivity ? 0.18 : 0.12,
      operationalSimplicity: 0.12,
      requirementCoverage: 0.18,
    };
  }
  return {
    cost: 0.2,
    performance: 0.18,
    reliability: 0.16,
    security: highSensitivity ? 0.2 : 0.14,
    operationalSimplicity: 0.14,
    requirementCoverage: 0.18,
  };
}

function costEfficiencyScore(
  cost: CostEstimate | undefined,
  budget?: number,
): number {
  const expected = cost?.totalMonthlyExpectedUsd;
  if (expected === undefined) {
    return 55;
  }
  if (budget === undefined) {
    return expected < 500 ? 78 : expected < 1500 ? 65 : 50;
  }
  if (expected <= budget) {
    return 88;
  }
  if (expected <= budget * 1.15) {
    return 62;
  }
  if (expected <= budget * 1.4) {
    return 45;
  }
  return 32;
}

function findingPenalty(findings: ReviewFinding[], dimension: string): number {
  const relevant = findings.filter((f) => {
    if (f.reviewer === dimension) {
      return true;
    }
    if (dimension === "security" && f.reviewer === "security_reliability") {
      return f.title.toLowerCase().includes("security");
    }
    if (dimension === "reliability" && f.reviewer === "security_reliability") {
      return (
        f.title.toLowerCase().includes("reliab") ||
        f.title.toLowerCase().includes("fail") ||
        f.title.toLowerCase().includes("recover")
      );
    }
    if (dimension === "reliability" && f.reviewer === "reliability") {
      return true;
    }
    if (dimension === "performance" && f.reviewer === "performance") {
      return true;
    }
    if (dimension === "cost" && f.reviewer === "cost") {
      return true;
    }
    return false;
  });
  const critical = relevant.filter(
    (f) => f.severity === "critical" || f.blocksRecommendation,
  ).length;
  const high = relevant.filter((f) => f.severity === "high").length;
  return Math.min(40, critical * 18 + high * 8);
}

function componentCountFallback(variant: ArchitectureVariant): number {
  const n = variant.components.length;
  if (n >= 8) {
    return 92;
  }
  if (n >= 5) {
    return 82;
  }
  if (n >= 3) {
    return 68;
  }
  return 50;
}

function strategyDimensionScores(variant: ArchitectureVariant): {
  performance: number;
  reliability: number;
  operationalSimplicity: number;
} {
  switch (variant.strategy) {
    case "cost-conscious":
      return { performance: 62, reliability: 65, operationalSimplicity: 78 };
    case "serverless":
      return { performance: 72, reliability: 70, operationalSimplicity: 68 };
    case "scalability-focused":
      return { performance: 86, reliability: 84, operationalSimplicity: 58 };
    default:
      return { performance: 76, reliability: 78, operationalSimplicity: 72 };
  }
}

export function computeWeightedScorecard(input: {
  variant: ArchitectureVariant;
  cost?: CostEstimate;
  findings: ReviewFinding[];
  requirements: RequirementsModel;
  requirementsCoverageScore?: number;
}): {
  scorecard: {
    cost: number;
    performance: number;
    reliability: number;
    security: number;
    operationalSimplicity: number;
    overall: number;
    explanation: string;
    weights: Record<string, number>;
    weightedBreakdown: Record<string, number>;
  };
  weights: ScoreWeights;
} {
  const weights = deriveScoreWeights(input.requirements);
  const strategy = strategyDimensionScores(input.variant);
  const budget = input.requirements.constraints.monthlyBudgetUsd;

  const raw = {
    cost: costEfficiencyScore(input.cost, budget),
    performance: Math.max(35, strategy.performance - findingPenalty(input.findings, "performance")),
    reliability: Math.max(
      35,
      strategy.reliability - findingPenalty(input.findings, "reliability"),
    ),
    security: Math.max(
      40,
      75 - findingPenalty(input.findings, "security"),
    ),
    operationalSimplicity: Math.max(
      35,
      strategy.operationalSimplicity - (input.variant.components.length > 10 ? 12 : 0),
    ),
    requirementCoverage:
      input.requirementsCoverageScore ?? componentCountFallback(input.variant),
  };

  const weightedBreakdown: Record<string, number> = {
    cost: raw.cost * weights.cost,
    performance: raw.performance * weights.performance,
    reliability: raw.reliability * weights.reliability,
    security: raw.security * weights.security,
    operationalSimplicity: raw.operationalSimplicity * weights.operationalSimplicity,
    requirementCoverage: raw.requirementCoverage * weights.requirementCoverage,
  };

  const overall = Math.round(
    Object.values(weightedBreakdown).reduce((a, b) => a + b, 0),
  );

  const topServices = input.variant.components
    .slice(0, 3)
    .map((c) => c.serviceName)
    .join(", ");
  const costUsd = input.cost?.totalMonthlyExpectedUsd?.toFixed(0) ?? "?";
  const explanation = `Weighted score (${input.variant.strategy}): cost efficiency ${raw.cost}, coverage ${raw.requirementCoverage}. Indicative ~$${costUsd}/mo. Services include ${topServices || "n/a"}. Weights reflect ${budget !== undefined ? `budget $${budget}/mo` : "balanced priorities"}.`;

  return {
    weights,
    scorecard: {
      cost: raw.cost,
      performance: raw.performance,
      reliability: raw.reliability,
      security: raw.security,
      operationalSimplicity: raw.operationalSimplicity,
      overall: Math.max(0, Math.min(100, overall)),
      explanation,
      weights: { ...weights },
      weightedBreakdown,
    },
  };
}