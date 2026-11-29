import type { ArchitectureVariant, CostEstimate, RequirementsModel } from "@/src/types";

import type { BudgetFeasibility } from "./budget-feasibility";

type Input = {
  requirements: RequirementsModel;
  recommendedVariantId: string;
  variants: ArchitectureVariant[];
  costs: CostEstimate[];
  rationale: string;
  feasibility?: BudgetFeasibility;
};

function firstSentence(text: string): string {
  const m = /^[\s\S]*?[.!?](?=\s|$)/.exec(text.trim());
  return (m?.[0] ?? text).trim().slice(0, 300);
}

export function buildExecutiveSummary(input: Input): string {
  const recommended = input.variants.find((v) => v.id === input.recommendedVariantId);
  const cost = input.costs.find((c) => c.variantId === input.recommendedVariantId);
  const expected = cost?.totalMonthlyExpectedUsd;
  const budgetLine = input.feasibility
    ? input.feasibility.statement
    : expected !== undefined
      ? `Indicative monthly cost ~$${expected.toFixed(0)}.`
      : "Cost is indicative pending catalogue coverage.";
  const drivers = input.feasibility?.drivers.length
    ? `Top cost drivers: ${input.feasibility.drivers.map((d) => `${d.serviceName} ~$${Math.round(d.usd)} (${d.sharePct}%)`).join(", ")}.`
    : "";

  const provider = recommended?.provider?.toUpperCase() ?? "cloud";
  const purpose = input.requirements.businessPurpose ?? input.requirements.projectSummary.slice(0, 280);

  return [
    `Project: ${input.requirements.projectType}. ${purpose}`,
    `Recommendation: ${recommended?.name ?? input.recommendedVariantId} on ${provider}.`,
    budgetLine,
    drivers,
    firstSentence(input.rationale),
  ]
    .filter(Boolean)
    .join(" ");
}
