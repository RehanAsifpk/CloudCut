import type {
  ArchitectureVariant,
  CostEstimate,
  RequirementsModel,
  ReviewFinding,
} from "@/src/types";

import type { CriticResult } from "./optimization-critic";

function serviceSet(v: ArchitectureVariant): Set<string> {
  return new Set(v.components.map((c) => c.serviceId));
}

function jaccard(a: Set<string>, b: Set<string>): number {
  const inter = [...a].filter((x) => b.has(x)).length;
  const union = new Set([...a, ...b]).size;
  return union === 0 ? 1 : inter / union;
}

export function buildFallbackCriticResult(
  requirements: RequirementsModel,
  variants: ArchitectureVariant[],
  costs: CostEstimate[],
  priorFindings: ReviewFinding[],
): CriticResult {
  const findings: ReviewFinding[] = [];
  const targets = new Set<string>();
  const budget = requirements.constraints.monthlyBudgetUsd;

  for (const cost of costs) {
    if (budget !== undefined && (cost.totalMonthlyExpectedUsd ?? 0) > budget * 1.05) {
      const drivers = [...cost.components]
        .sort((a, b) => (b.monthlyExpectedUsd ?? 0) - (a.monthlyExpectedUsd ?? 0))
        .slice(0, 2);
      findings.push({
        reviewer: "critic",
        severity: "high",
        title: `Variant ${cost.variantId} exceeds budget`,
        description: `Estimated $${(cost.totalMonthlyExpectedUsd ?? 0).toFixed(0)}/mo vs budget $${budget}/mo; largest lines ${drivers
          .map((d) => `${d.serviceName} $${(d.monthlyExpectedUsd ?? 0).toFixed(0)}`)
          .join(", ")}.`,
        affectedComponentIds: drivers.map((d) => d.componentId),
        evidenceOrReasoning: "Deterministic estimate from official list prices compared to the user's budget.",
        recommendation: "Downsize the largest SKU-priced line or switch it to a scale-to-zero service.",
        blocksRecommendation: true,
      });
      targets.add(cost.variantId);
    }
  }

  for (let i = 0; i < variants.length; i++) {
    for (let j = i + 1; j < variants.length; j++) {
      const a = variants[i]!;
      const b = variants[j]!;
      if (a.provider === b.provider && jaccard(serviceSet(a), serviceSet(b)) >= 0.85) {
        findings.push({
          reviewer: "critic",
          severity: "medium",
          title: `${a.name} and ${b.name} are near-duplicates`,
          description: "Both variants use almost the same services, so the comparison offers no real strategic alternative.",
          affectedComponentIds: [],
          evidenceOrReasoning: `Shared services: ${[...serviceSet(a)].filter((s) => serviceSet(b).has(s)).join(", ")}.`,
          recommendation: "Differentiate compute model, data tier or messaging between the variants.",
          blocksRecommendation: false,
        });
      }
    }
  }

  const blockers = priorFindings.filter((f) => f.blocksRecommendation);
  if (blockers.length > 0) {
    findings.push({
      reviewer: "critic",
      severity: "high",
      title: "Prior blocker findings remain unresolved",
      description:
        "Earlier findings marked as blockers must be addressed or disclosed in the recommendation.",
      affectedComponentIds: blockers.flatMap((f) => f.affectedComponentIds),
      evidenceOrReasoning: blockers.map((f) => f.title).join("; "),
      recommendation: "Resolve blockers or explicitly disclose in final recommendation.",
      blocksRecommendation: true,
    });
    for (const v of variants) {
      if (blockers.some((f) => f.affectedComponentIds.some((id) => v.components.some((c) => c.id === id)))) {
        targets.add(v.id);
      }
    }
  }

  const revisable = priorFindings.filter(
    (f) => (f.reviewer === "reliability" || f.reviewer === "security_reliability") && f.severity === "medium",
  );
  for (const v of variants) {
    if (revisable.some((f) => f.affectedComponentIds.some((id) => v.components.some((c) => c.id === id)))) {
      targets.add(v.id);
    }
  }

  return {
    findings,
    needsRevision: targets.size > 0,
    revisionSummary: targets.size > 0 ? `Targeted fixes for ${[...targets].join(", ")}` : undefined,
    targetVariantIds: [...targets],
  };
}
