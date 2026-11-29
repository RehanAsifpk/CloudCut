import { getServiceById } from "@/src/providers/load-catalogue";
import type { ArchitectureVariant, CostEstimate } from "@/src/types";

import { buildBudgetFeasibility, type CostCategory } from "./budget-feasibility";
import type { RequirementsModel } from "@/src/types";

export type ProviderComparison = {
  summary: string;
  rows: Array<{ dimension: string; aws: string; azure: string; edge: "aws" | "azure" | "even" }>;
};

type Candidate = { variant: ArchitectureVariant; cost: CostEstimate; overall: number };

const OPS_SCORE = { low: 1, medium: 2, high: 3 } as const;

function opsEffort(variant: ArchitectureVariant): number {
  const scores = variant.components
    .map((c) => getServiceById(variant.provider, c.serviceId)?.opsEffort)
    .filter((e): e is keyof typeof OPS_SCORE => e !== undefined)
    .map((e) => OPS_SCORE[e]);
  return scores.length > 0 ? scores.reduce((s, x) => s + x, 0) / scores.length : 2;
}

function usd(n: number | undefined): string {
  return n === undefined ? "n/a" : `$${Math.round(n).toLocaleString("en-US")}`;
}

function edge(a: number | undefined, b: number | undefined, lowerIsBetter = true, tolerance = 0.1): "aws" | "azure" | "even" {
  if (a === undefined || b === undefined) return "even";
  if (Math.abs(a - b) <= Math.max(a, b) * tolerance) return "even";
  return (a < b) === lowerIsBetter ? "aws" : "azure";
}

/** Side-by-side comparison of the best AWS and best Azure variant, explaining close calls instead of hiding them. */
export function buildProviderComparison(
  candidates: Candidate[],
  requirements: RequirementsModel,
  recommendedVariantId: string,
): ProviderComparison | undefined {
  const best = (p: "aws" | "azure") =>
    candidates
      .filter((c) => c.variant.provider === p)
      .sort((a, b) => (a.variant.id === recommendedVariantId ? -1 : b.variant.id === recommendedVariantId ? 1 : b.overall - a.overall))[0];
  const aws = best("aws");
  const azure = best("azure");
  if (!aws || !azure) return undefined;

  const cat = (c: Candidate, category: CostCategory) =>
    buildBudgetFeasibility(c.variant, c.cost, requirements).breakdown.find((b) => b.category === category)?.usd;
  const rows: ProviderComparison["rows"] = [];
  const addCost = (dimension: string, a?: number, z?: number) => {
    if ((a ?? 0) === 0 && (z ?? 0) === 0) return;
    rows.push({ dimension, aws: usd(a), azure: usd(z), edge: edge(a, z) });
  };
  addCost("Total expected / month", aws.cost.totalMonthlyExpectedUsd, azure.cost.totalMonthlyExpectedUsd);
  rows.push({
    dimension: "Cost range (low–high)",
    aws: `${usd(aws.cost.totalMonthlyLowUsd)}–${usd(aws.cost.totalMonthlyHighUsd)}`,
    azure: `${usd(azure.cost.totalMonthlyLowUsd)}–${usd(azure.cost.totalMonthlyHighUsd)}`,
    edge: edge(aws.cost.totalMonthlyHighUsd, azure.cost.totalMonthlyHighUsd),
  });
  addCost("Storage economics", cat(aws, "storage"), cat(azure, "storage"));
  addCost("Processing", cat(aws, "processing"), cat(azure, "processing"));
  addCost("Analytics", cat(aws, "analytics"), cat(azure, "analytics"));
  addCost("Monitoring", cat(aws, "monitoring"), cat(azure, "monitoring"));
  const opsA = opsEffort(aws.variant);
  const opsZ = opsEffort(azure.variant);
  rows.push({
    dimension: "Operational complexity (catalogue ops effort, 1 = low)",
    aws: `${opsA.toFixed(1)} across ${aws.variant.components.length} services`,
    azure: `${opsZ.toFixed(1)} across ${azure.variant.components.length} services`,
    edge: edge(opsA, opsZ, true, 0.05),
  });
  rows.push({
    dimension: "Weighted score",
    aws: String(aws.overall),
    azure: String(azure.overall),
    edge: edge(aws.overall, azure.overall, false, 0.03),
  });
  const regions = requirements.constraints.preferredRegions;
  rows.push({
    dimension: "Region",
    aws: regions.length ? `${regions.join(", ")} requested; priced at us-east-1 list` : "priced at us-east-1 list",
    azure: regions.length ? `${regions.join(", ")} requested; priced at eastus list` : "priced at eastus list",
    edge: "even",
  });

  const recommended = recommendedVariantId === aws.variant.id ? aws : recommendedVariantId === azure.variant.id ? azure : undefined;
  const other = recommended === aws ? azure : aws;
  const decisive = rows.filter((r) => r.edge !== "even" && r.dimension !== "Weighted score");
  const closeScore = Math.abs(aws.overall - azure.overall) <= 3;
  const ea = aws.cost.totalMonthlyExpectedUsd ?? 0;
  const ez = azure.cost.totalMonthlyExpectedUsd ?? 0;
  const closeCost = Math.abs(ea - ez) <= Math.max(ea, ez) * 0.1;
  const forRec = recommended ? decisive.filter((r) => r.edge === recommended.variant.provider).map((r) => r.dimension.toLowerCase()) : [];
  const against = recommended ? decisive.filter((r) => r.edge === other.variant.provider).map((r) => r.dimension.toLowerCase()) : [];
  const summary = recommended
    ? [
        `${recommended.variant.provider.toUpperCase()} (${recommended.variant.name}) is recommended over ${other.variant.provider.toUpperCase()} (${other.variant.name}).`,
        closeScore || closeCost
          ? `The providers are close (${closeScore ? `scores ${aws.overall} vs ${azure.overall}` : ""}${closeScore && closeCost ? ", " : ""}${closeCost ? `expected cost ${usd(ea)} vs ${usd(ez)}` : ""}), so the choice rests on specific differences rather than a clear margin.`
          : "",
        forRec.length > 0 ? `It leads on ${forRec.join(", ")}.` : "",
        against.length > 0 ? `${other.variant.provider.toUpperCase()} leads on ${against.join(", ")} — choose it if that matters more to the team.` : "",
      ]
        .filter(Boolean)
        .join(" ")
    : "The recommended variant is not among the compared provider candidates.";
  return { summary, rows };
}
