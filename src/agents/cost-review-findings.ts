import type { CostEstimate, RequirementsModel, ReviewFinding } from "@/src/types";

export function buildCostReviewFindings(
  variantId: string,
  cost: CostEstimate,
  requirements: RequirementsModel,
): ReviewFinding[] {
  const findings: ReviewFinding[] = [];
  const budget = requirements.constraints.monthlyBudgetUsd;
  const expected = cost.totalMonthlyExpectedUsd;

  if (budget !== undefined && expected !== undefined && expected > budget) {
    const drivers = [...cost.components]
      .filter((c) => (c.monthlyExpectedUsd ?? 0) > 0)
      .sort((a, b) => (b.monthlyExpectedUsd ?? 0) - (a.monthlyExpectedUsd ?? 0))
      .slice(0, 3);
    findings.push({
      reviewer: "cost",
      severity: expected > budget * 1.25 ? "high" : "medium",
      title: "Indicative cost exceeds stated budget",
      description: `Estimated ~$${expected.toFixed(0)}/mo vs budget $${budget}/mo. Main drivers: ${drivers
        .map((d) => `${d.serviceName} ~$${(d.monthlyExpectedUsd ?? 0).toFixed(0)}`)
        .join(", ")}.`,
      affectedComponentIds: drivers.map((c) => c.componentId),
      evidenceOrReasoning:
        drivers[0]?.formulaDescription ?? "Official list prices applied to derived usage.",
      recommendation:
        "Right-size the largest lines: smaller SKU, scale-to-zero compute, or remove always-on services the workload does not need.",
      blocksRecommendation: expected > budget * 1.5,
    });
  }

  const expensive = [...cost.components]
    .filter((c) => (c.monthlyExpectedUsd ?? 0) > 0)
    .sort((a, b) => (b.monthlyExpectedUsd ?? 0) - (a.monthlyExpectedUsd ?? 0))
    .slice(0, 2);

  for (const line of expensive) {
    if ((line.monthlyExpectedUsd ?? 0) < 15) {
      continue;
    }
    findings.push({
      reviewer: "cost",
      severity: "info",
      title: `Largest cost line: ${line.serviceName}`,
      description: `${line.formulaDescription} (~$${line.monthlyExpectedUsd?.toFixed(0)}/mo expected).`,
      affectedComponentIds: [line.componentId],
      evidenceOrReasoning: line.pricingSourceLabel,
      recommendation: "Validate usage assumptions against real job volume and API quotas.",
      blocksRecommendation: false,
    });
  }

  if (cost.warnings.length > 0) {
    findings.push({
      reviewer: "cost",
      severity: "low",
      title: "Pricing coverage gaps",
      description: cost.warnings.join(" "),
      affectedComponentIds: [],
      evidenceOrReasoning: "Some services lack complete catalogue pricing.",
      recommendation: "Treat totals as indicative until missing rates are filled.",
      blocksRecommendation: false,
    });
  }

  void variantId;
  return findings;
}