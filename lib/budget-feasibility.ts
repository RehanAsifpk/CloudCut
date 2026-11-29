import { archiveUsage, buildDataWorkloadContext } from "@/src/pricing/data-workload";
import { findPricing } from "@/src/pricing/load-pricing";
import type { ArchitectureVariant, CostEstimate, RequirementsModel } from "@/src/types";

export type CostCategory =
  | "storage"
  | "processing"
  | "orchestration"
  | "analytics"
  | "monitoring"
  | "network"
  | "security"
  | "application"
  | "other";

export type BudgetFeasibility = {
  variantId: string;
  budgetUsd?: number;
  expectedUsd?: number;
  lowUsd?: number;
  highUsd?: number;
  status: "within" | "at_risk" | "exceeds" | "unknown";
  statement: string;
  breakdown: Array<{ category: CostCategory; usd: number }>;
  drivers: Array<{ serviceName: string; usd: number; sharePct: number; assumption: string }>;
  reductions: Array<{ option: string; estimatedSavingsUsd?: number; tradeoff: string }>;
  notes: string[];
};

const CATEGORY_BY_KIND: Record<string, CostCategory> = {
  "object-storage": "storage",
  "archive-storage": "storage",
  "file-storage": "storage",
  etl: "processing",
  spark: "processing",
  "batch-containers": "processing",
  "batch-vm": "processing",
  "stream-processing": "processing",
  scheduler: "orchestration",
  workflow: "orchestration",
  queue: "orchestration",
  events: "orchestration",
  pubsub: "orchestration",
  "query-scan": "analytics",
  warehouse: "analytics",
  "warehouse-provisioned": "analytics",
  observability: "monitoring",
  tracing: "monitoring",
  nat: "network",
  cdn: "network",
  "load-balancer": "network",
  dns: "network",
  secrets: "security",
  kms: "security",
  waf: "security",
  auth: "security",
};

function categoryFor(variant: ArchitectureVariant, componentId: string): CostCategory {
  const component = variant.components.find((c) => c.id === componentId);
  const kind = component ? findPricing(variant.provider, component.serviceId)?.usageKind : undefined;
  if (!kind) return "other";
  if ((kind === "functions" || kind === "containers") && /collect|ingest|transform|worker|job|pipeline/i.test(`${component?.purpose}`)) {
    return "processing";
  }
  return CATEGORY_BY_KIND[kind] ?? "application";
}

function usd(n: number): string {
  return `$${Math.round(n).toLocaleString("en-US")}`;
}

function rate(provider: ArchitectureVariant["provider"], serviceId: string, dimension: string): number | undefined {
  const meter = findPricing(provider, serviceId)?.meters.find((m) => m.dimension === dimension);
  const tier = meter?.tiers?.find((t) => t.unitPriceUsd > 0);
  return tier && meter ? tier.unitPriceUsd / meter.unitQuantity : undefined;
}

export function buildBudgetFeasibility(
  variant: ArchitectureVariant,
  cost: CostEstimate,
  requirements: RequirementsModel,
): BudgetFeasibility {
  const budget = requirements.constraints.monthlyBudgetUsd;
  const expected = cost.totalMonthlyExpectedUsd;
  const low = cost.totalMonthlyLowUsd;
  const high = cost.totalMonthlyHighUsd;

  const byCategory = new Map<CostCategory, number>();
  for (const line of cost.components) {
    const cat = categoryFor(variant, line.componentId);
    byCategory.set(cat, (byCategory.get(cat) ?? 0) + (line.monthlyExpectedUsd ?? 0));
  }
  const breakdown = [...byCategory.entries()]
    .map(([category, v]) => ({ category, usd: Math.round(v * 100) / 100 }))
    .filter((b) => b.usd > 0)
    .sort((a, b) => b.usd - a.usd);

  const total = expected ?? 0;
  const drivers = [...cost.components]
    .filter((c) => (c.monthlyExpectedUsd ?? 0) > 0)
    .sort((a, b) => (b.monthlyExpectedUsd ?? 0) - (a.monthlyExpectedUsd ?? 0))
    .slice(0, 3)
    .map((c) => ({
      serviceName: c.serviceName,
      usd: c.monthlyExpectedUsd ?? 0,
      sharePct: total > 0 ? Math.round(((c.monthlyExpectedUsd ?? 0) / total) * 100) : 0,
      assumption: String(c.usageAssumptions.calculationBasis ?? c.formulaDescription).slice(0, 220),
    }));

  const uncertain = [...cost.components]
    .filter((c) => c.monthlyHighUsd !== undefined && c.monthlyExpectedUsd !== undefined)
    .sort((a, b) => (b.monthlyHighUsd! - b.monthlyExpectedUsd!) - (a.monthlyHighUsd! - a.monthlyExpectedUsd!))[0];

  let status: BudgetFeasibility["status"] = "unknown";
  let statement: string;
  if (budget === undefined || expected === undefined) {
    statement = expected === undefined ? "Total cost could not be fully derived; budget fit is unknown." : `No budget stated; expected ${usd(expected)}/month.`;
  } else if (expected > budget) {
    status = "exceeds";
    statement = `Does not fit: expected ${usd(expected)}/month exceeds the ${usd(budget)} budget by ${usd(expected - budget)} under the stated requirements and the assumptions shown.`;
  } else if (high !== undefined && high > budget) {
    status = "at_risk";
    statement = `Fits only at expected usage: ${usd(expected)}/month vs ${usd(budget)} budget (${usd(budget - expected)} headroom), but the high case reaches ${usd(high)}${uncertain ? ` — mostly ${uncertain.serviceName}` : ""}. Budget feasibility depends on validating those assumptions.`;
  } else {
    status = "within";
    statement = `Fits: expected ${usd(expected)}/month and high case ${usd(high ?? expected)} are within the ${usd(budget)} budget.`;
  }

  const notes: string[] = [];
  const reductions: BudgetFeasibility["reductions"] = [];
  const data = buildDataWorkloadContext(requirements.workloadProfile);
  const storeLine = cost.components.find((c) => c.usageAssumptions.steadyStateUsd !== undefined);
  if (storeLine) {
    const a = storeLine.usageAssumptions;
    notes.push(
      `Storage grows until month ${a.steadyStateMonth}: about ${usd(Number(a.month1Usd))} in month 1, ${usd(Number(a.month12Usd))} in month 12 and ${usd(Number(a.steadyStateUsd))} at steady state (the steady-state figure is what the total uses).`,
    );
    const saved = Number(a.withoutLifecycleUsd) - Number(a.steadyStateUsd);
    if (saved > 0) notes.push(`Lifecycle tiering is already applied; keeping everything in the hot tier would cost ${usd(Number(a.withoutLifecycleUsd))}/month (${usd(saved)} more).`);
  }
  if (data && storeLine) {
    const store = variant.components.find((c) => c.id === storeLine.componentId);
    const archiveId = variant.provider === "aws" ? "aws-s3-glacier-deep-archive" : "azure-blob-archive";
    const coldRate = store ? rate(variant.provider, store.serviceId, "coldStorageGb") : undefined;
    const archiveRate = rate(variant.provider, archiveId, "storageGb");
    const archivable = archiveUsage(data, "mid");
    if (coldRate !== undefined && archiveRate !== undefined && archivable > 0 && !variant.components.some((c) => c.serviceId === archiveId)) {
      reductions.push({
        option: `Move raw and failed data older than 90 days to the archive tier (${variant.provider === "aws" ? "S3 Glacier Deep Archive" : "Blob Archive"})`,
        estimatedSavingsUsd: Math.round(archivable * (coldRate - archiveRate)),
        tradeoff: "Retrieval takes hours and is billed per GB; reprocessing old raw data becomes slow. Suitable if old raw data is kept for compliance only.",
      });
    }
    if (!data.compressionRatio) {
      const storageUsd = Number(storeLine.usageAssumptions.steadyStateUsd ?? 0);
      reductions.push({
        option: "Store raw files compressed and processed data as partitioned Parquet (assume 3× smaller; verify on a sample day)",
        estimatedSavingsUsd: Math.round(storageUsd * (2 / 3)),
        tradeoff: "Compression ratio is not stated; JSON/CSV commonly compress 3–10×, already-compressed binaries barely at all.",
      });
    }
  }
  const scan = cost.components.find((c) => /scanned/i.test(c.formulaDescription));
  if (scan && (scan.monthlyHighUsd ?? 0) > (scan.monthlyExpectedUsd ?? 0)) {
    reductions.push({
      option: "Partition processed data by date, use columnar formats, and build aggregated tables for dashboards",
      estimatedSavingsUsd: Math.round((scan.monthlyExpectedUsd ?? 0) - (scan.monthlyLowUsd ?? 0)),
      tradeoff: "Requires modelling work by the data engineers; keeps scan cost near the low case and caps the high case.",
    });
  }
  const warehouse = cost.components.find((c) => /RPU|pool-hour|DW\d+c/i.test(c.formulaDescription));
  if (warehouse) {
    reductions.push({
      option: "Limit warehouse active hours (pause/auto-pause outside 8 business hours) and keep only 30–90 days of curated data in it",
      estimatedSavingsUsd: Math.round((warehouse.monthlyExpectedUsd ?? 0) * 0.2),
      tradeoff: "Queries outside the window wait for resume or go to the lake engine.",
    });
  }
  const nat = cost.components.find((c) => /NAT/i.test(c.serviceName));
  if (nat && (nat.monthlyExpectedUsd ?? 0) > 50) {
    reductions.push({
      option: "Have partners push files directly to object storage, and use VPC/private endpoints instead of routing ingest through NAT",
      estimatedSavingsUsd: Math.round((nat.monthlyExpectedUsd ?? 0) * 0.75),
      tradeoff: "Needs partner cooperation and network changes.",
    });
  }

  return {
    variantId: variant.id,
    budgetUsd: budget,
    expectedUsd: expected,
    lowUsd: low,
    highUsd: high,
    status,
    statement,
    breakdown,
    drivers,
    reductions,
    notes,
  };
}
