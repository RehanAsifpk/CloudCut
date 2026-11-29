import { buildBudgetFeasibility } from "@/lib/budget-feasibility";
import { describeCapacity } from "@/lib/processing-capacity";
import { formatGb, profileValue } from "@/lib/workload-quantities";
import { allocateDatasets, buildDataWorkloadContext, primaryTransformComponent } from "@/src/pricing/data-workload";
import { findPricing } from "@/src/pricing/load-pricing";
import type { ArchitectureVariant, CostEstimate, RequirementsModel, ReviewFinding } from "@/src/types";

type Component = ArchitectureVariant["components"][number];

export const MODELLING_PREFIX = "Modelling:";

function num(v: unknown): number | undefined {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v.replace(/[^0-9.]/g, "")) : NaN;
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Parallel vCPU a transform component is configured for, or undefined when the design leaves it open. */
export function configuredParallelVcpu(component: Component, usageKind: string): number | undefined {
  const c = component.configuration ?? {};
  const direct = num(c.parallelVcpu) ?? num(c.maxvCpus) ?? num(c.dataFlowCoreCount);
  if (direct !== undefined) return direct;
  const workers = num(c.numberOfWorkers) ?? num(c.workers) ?? num(c.dpu) ?? num(c.maxCapacity);
  if (workers !== undefined) return workers * 4;
  const parallel = num(c.parallelism) ?? num(c.maxConcurrency) ?? num(c.nodes);
  if (parallel !== undefined) return parallel * (num(c.vcpu) ?? (usageKind === "batch-vm" ? 2 : 1));
  return undefined;
}

export function retentionConfigured(component: Component): boolean {
  const cfg = Object.entries(component.configuration ?? {})
    .map(([k, v]) => `${k} ${String(v)}`)
    .join(" ");
  return /lifecycle|retention|expir|delete per/i.test(`${cfg} ${component.purpose}`);
}

export function failedRecordsSeparated(component: Component): boolean {
  const cfg = Object.entries(component.configuration ?? {})
    .map(([k, v]) => `${k} ${String(v)}`)
    .join(" ");
  return /fail|error|quarantin|reject|dead/i.test(`${component.purpose} ${component.logicalComponentId} ${cfg}`);
}

/**
 * Deterministic modelling-defect findings for data workloads: volume, retention, SLA capacity,
 * parallelism, analytics assumptions and budget feasibility. Titles start with "Modelling:" so the
 * revision planner routes them to targeted fixes only.
 */
export function buildModelingReviewFindings(
  variant: ArchitectureVariant,
  cost: CostEstimate,
  requirements: RequirementsModel,
): ReviewFinding[] {
  const data = buildDataWorkloadContext(requirements.workloadProfile);
  if (!data) return [];
  const findings: ReviewFinding[] = [];
  const statedDaily = profileValue(requirements.workloadProfile, "dataIngestDaily");
  const modelDaily = requirements.workloadMetrics?.dailyDataVolumeGb;
  if (statedDaily !== undefined && typeof modelDaily === "number" && Math.abs(modelDaily - statedDaily) > statedDaily * 0.02) {
    findings.push({
      reviewer: "cost",
      severity: "high",
      title: `${MODELLING_PREFIX} daily volume differs from the brief`,
      description: `The requirements model uses ${modelDaily} GB/day but the brief states ${statedDaily} GB/day.`,
      affectedComponentIds: [],
      evidenceOrReasoning: "Workload profile extracted from the brief text.",
      recommendation: "Use the stated daily volume; never divide a daily figure by 30.",
      blocksRecommendation: true,
    });
  }

  const cap = data.capacity;
  const engine = primaryTransformComponent(variant);
  const kind = engine ? findPricing(variant.provider, engine.serviceId)?.usageKind : undefined;
  if (!engine || !kind) {
    findings.push({
      reviewer: "performance",
      severity: "high",
      title: `${MODELLING_PREFIX} no transform engine for the stated daily volume`,
      description: `${formatGb(data.dailyIngestGb)}/day must be processed but no ETL, Spark, batch or container worker is mapped.`,
      affectedComponentIds: [],
      evidenceOrReasoning: cap ? describeCapacity(cap) : "Daily volume stated in the brief.",
      recommendation: "Add a transform engine sized from the capacity model (managed Spark ETL or containerised batch workers).",
      blocksRecommendation: true,
    });
  } else if (kind === "functions") {
    findings.push({
      reviewer: "performance",
      severity: "high",
      title: `${MODELLING_PREFIX} transform engine cannot meet the processing window`,
      description: `${engine.serviceName} is the only transform compute. Function time limits make a ${formatGb(data.dailyIngestGb)} daily transform impractical.`,
      affectedComponentIds: [engine.id],
      evidenceOrReasoning: cap ? describeCapacity(cap) : "Function execution limits from the catalogue.",
      recommendation: "Move transforms to managed Spark ETL or batch workers; keep functions for collection only.",
      blocksRecommendation: true,
    });
  } else if (cap?.minParallelVcpu && cap.windowHours !== undefined) {
    const configured = configuredParallelVcpu(engine, kind);
    const needed = cap.minParallelVcpu.high;
    if (configured === undefined || configured < needed) {
      findings.push({
        reviewer: "performance",
        severity: "medium",
        title: `${MODELLING_PREFIX} parallelism not set for the processing window`,
        description:
          configured === undefined
            ? `${engine.serviceName} has no parallelism configured, so the ${cap.windowHours}-hour window is asserted rather than demonstrated.`
            : `${engine.serviceName} is configured for ${configured} vCPU but the pessimistic capacity case needs ${needed}.`,
        affectedComponentIds: [engine.id],
        evidenceOrReasoning: describeCapacity(cap),
        recommendation: `Configure at least ${needed} parallel vCPU (pessimistic case) and alarm when a run exceeds ${(cap.windowHours * cap.targetFraction).toFixed(1)} h.`,
        blocksRecommendation: false,
      });
    }
  }

  const allocation = allocateDatasets(variant, data.datasets);
  for (const [componentId, kinds] of allocation.entries()) {
    const store = variant.components.find((c) => c.id === componentId);
    if (!store) continue;
    if (kinds.some((k) => k !== "failed") && !retentionConfigured(store)) {
      findings.push({
        reviewer: "reliability",
        severity: "medium",
        title: `${MODELLING_PREFIX} retention not configured on ${store.serviceName}`,
        description: `${kinds.join(" and ")} data on ${store.serviceName} has stated retention periods but no lifecycle/expiry rule is defined, so retention is not enforced and storage grows without bound.`,
        affectedComponentIds: [store.id],
        evidenceOrReasoning: data.datasets.filter((d) => kinds.includes(d.kind)).map((d) => `${d.kind}: ${d.retentionDays} days`).join("; "),
        recommendation: "Add lifecycle rules per prefix: tier down after 30/90 days and expire each dataset at its retention period.",
        blocksRecommendation: false,
      });
    }
    if (kinds.includes("failed") && !failedRecordsSeparated(store)) {
      findings.push({
        reviewer: "reliability",
        severity: "low",
        title: `${MODELLING_PREFIX} no separate location for failed records`,
        description: `Failed records must be stored separately for investigation, but ${store.serviceName} has no dedicated prefix/container for them.`,
        affectedComponentIds: [store.id],
        evidenceOrReasoning: "Brief: failed records stored separately.",
        recommendation: "Write rejected records to a failed/ prefix with the validation error attached.",
        blocksRecommendation: false,
      });
    }
  }
  if (allocation.size === 0) {
    findings.push({
      reviewer: "reliability",
      severity: "high",
      title: `${MODELLING_PREFIX} retention cannot be satisfied without object storage`,
      description: "Stated raw/processed retention needs durable object storage, but none is mapped.",
      affectedComponentIds: [],
      evidenceOrReasoning: data.datasets.map((d) => `${d.kind}: ${d.retentionDays} days`).join("; "),
      recommendation: "Add object storage with lifecycle tiers.",
      blocksRecommendation: true,
    });
  }

  for (const line of cost.components) {
    const component = variant.components.find((c) => c.id === line.componentId);
    const k = component ? findPricing(variant.provider, component.serviceId)?.usageKind : undefined;
    if (!k || !["query-scan", "warehouse", "warehouse-provisioned"].includes(k)) continue;
    const expected = line.monthlyExpectedUsd ?? 0;
    const high = line.monthlyHighUsd ?? expected;
    if (expected < 25 && high < 100) continue;
    findings.push({
      reviewer: "cost",
      severity: high > expected * 3 ? "medium" : "low",
      title: `${MODELLING_PREFIX} analytics usage is assumed, not stated`,
      description: `${line.serviceName} is priced from assumed query volume and scan sizes: ~$${Math.round(expected)}/month expected, up to ~$${Math.round(high)} in the high case.`,
      affectedComponentIds: [line.componentId],
      evidenceOrReasoning: String(line.usageAssumptions.calculationBasis ?? line.formulaDescription),
      recommendation: "Confirm queries per analyst per day, typical data scanned per query and dashboard refresh frequency; partition and use columnar formats to keep scans small.",
      blocksRecommendation: false,
    });
    break;
  }

  const feasibility = buildBudgetFeasibility(variant, cost, requirements);
  if (feasibility.status === "at_risk") {
    findings.push({
      reviewer: "cost",
      severity: "medium",
      title: `${MODELLING_PREFIX} budget fit depends on unverified assumptions`,
      description: feasibility.statement,
      affectedComponentIds: feasibility.drivers.length ? cost.components.filter((c) => feasibility.drivers.some((d) => d.serviceName === c.serviceName)).map((c) => c.componentId) : [],
      evidenceOrReasoning: feasibility.drivers.map((d) => `${d.serviceName} ${d.sharePct}%: ${d.assumption}`).join(" | "),
      recommendation: feasibility.reductions.length
        ? `Validate the top drivers; reduction options: ${feasibility.reductions.map((r) => r.option).slice(0, 2).join("; ")}.`
        : "Validate the top cost drivers against a pilot run before committing to the budget.",
      blocksRecommendation: false,
    });
  }
  return findings;
}
