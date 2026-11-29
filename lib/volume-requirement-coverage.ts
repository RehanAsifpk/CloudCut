import {
  componentsWithCapability,
  variantHasCapability,
  workerComponents,
} from "@/src/providers/service-capabilities";
import { failedRecordsSeparated, retentionConfigured } from "@/src/agents/modeling-review-findings";
import { allocateDatasets, buildDataWorkloadContext, primaryTransformComponent } from "@/src/pricing/data-workload";
import { findPricing } from "@/src/pricing/load-pricing";
import type { ArchitectureVariant, RequirementsModel } from "@/src/types";

import { describeCapacity } from "./processing-capacity";
import type { CoverageRow } from "./requirement-coverage";
import { formatGb } from "./workload-quantities";
import {
  humanizeWorkloadMetricKey,
  listStatedNumericMetrics,
  NON_THROUGHPUT_METRIC_KEYS,
} from "./workload-metrics";

function names(variant: ArchitectureVariant, capabilities: string[]): string {
  return componentsWithCapability(variant, capabilities)
    .map((c) => c.serviceName)
    .join(", ");
}

function isThroughputMetric(key: string): boolean {
  if (key === "estimatedApiCallsPerMonth") {
    return false;
  }
  return (
    /^monthly/i.test(key) ||
    /perMonth$/i.test(key) ||
    /(runs|units|items|events|records|messages|transactions|requests)$/i.test(
      key,
    )
  );
}

function averageText(metricKey: string, value: number): string {
  if (/^monthly|PerMonth$/.test(metricKey) && !/User/.test(metricKey)) {
    return `~${(Math.round((value / 30) * 10) / 10).toLocaleString()}/day average`;
  }
  return `${value.toLocaleString()} stated`;
}

function evaluateStatedVolume(
  requirements: RequirementsModel,
  variant: ArchitectureVariant,
  metricKey: string,
  value: number,
): CoverageRow {
  const perDay = averageText(metricKey, value);
  const label = `Stated volume: ${value.toLocaleString()} ${humanizeWorkloadMetricKey(metricKey)}`;

  const asyncWorkload =
    requirements.requirements.backgroundJobs ||
    (requirements.processingPatterns?.some((p) =>
      /batch|async|queue|worker|scheduled/i.test(p),
    ) ??
      false);

  const asyncCaps = ["queue", "scheduler", "event-bus", "stream-ingestion"];
  const hasAsync = variantHasCapability(variant, asyncCaps);
  const workers = workerComponents(variant);
  const hasWorkers = workers.length > 0 || variantHasCapability(variant, ["batch-jobs"]);
  const hasInteractiveApi = variantHasCapability(variant, ["http-api", "static-site", "cdn"]);

  if (metricKey === "monthlyActiveUsers" || metricKey.includes("User")) {
    if (hasInteractiveApi) {
      return {
        requirement: label,
        status: "partially_met",
        explanation: `Service present: ${names(variant, ["http-api", "static-site", "cdn"])} for ${value.toLocaleString()} users. Peak concurrency and autoscaling configuration are not verified from the mapping alone.`,
      };
    }
    return {
      requirement: label,
      status: "unknown",
      explanation: `Stated ${value.toLocaleString()} MAU; mapping does not clearly show interactive serving capacity.`,
    };
  }

  if (asyncWorkload || isThroughputMetric(metricKey)) {
    if (hasWorkers && hasAsync) {
      return {
        requirement: label,
        status: "partially_met",
        explanation: `Services present: ${names(variant, asyncCaps)} feeding ${workers.map((w) => w.serviceName).join(", ") || "batch compute"} (${perDay}). Throughput is not proven: peak concurrency, external rate limits and per-item duration remain unverified.`,
      };
    }
    if (hasWorkers) {
      return {
        requirement: label,
        status: "partially_met",
        explanation: `Service present: ${workers.map((w) => w.serviceName).join(", ") || "Batch compute"} (${perDay}); durable queueing and backpressure are not mapped and throughput is not proven.`,
      };
    }
    return {
      requirement: label,
      status: "unknown",
      explanation: `Stated volume (${perDay}) cannot be validated without clear worker/queue components.`,
    };
  }

  return {
    requirement: label,
    status: "partially_met",
    explanation: `Stated ${perDay}. End-to-end capacity depends on workload type and is not verified from components alone.`,
  };
}

const PARALLELISM_NOTE: Record<string, string> = {
  etl: "managed Spark scales out by adding workers/DPUs",
  spark: "serverless Spark scales executors per job",
  "batch-containers": "array jobs fan out, but input files must be partitioned by the team",
  "batch-vm": "pool nodes fan out, but input files must be partitioned by the team",
  containers: "parallel job executions, but input files must be partitioned by the team",
};

/** Data-pipeline rows: separate "service present" from "configuration satisfies the requirement". */
function dataPipelineRows(requirements: RequirementsModel, variant: ArchitectureVariant): CoverageRow[] {
  const data = buildDataWorkloadContext(requirements.workloadProfile);
  if (!data) return [];
  const rows: CoverageRow[] = [];
  const cap = data.capacity;
  const window = cap?.windowHours;
  const engine = primaryTransformComponent(variant);
  const kind = engine ? findPricing(variant.provider, engine.serviceId)?.usageKind : undefined;
  const volumeLabel = `Process ${formatGb(data.dailyIngestGb)}/day${window !== undefined ? ` within ${window} hours` : ""}`;
  if (!engine || !kind) {
    rows.push({ requirement: volumeLabel, status: "not_met", explanation: "No transform engine (ETL, Spark, batch or container workers) is mapped." });
  } else if (kind === "functions") {
    rows.push({ requirement: volumeLabel, status: "not_met", explanation: `${engine.serviceName} is the only transform compute; function time limits make a ${formatGb(data.dailyIngestGb)} daily transform impractical without a batch or Spark engine.${cap ? ` ${describeCapacity(cap)}` : ""}` });
  } else if (!cap || window === undefined) {
    rows.push({ requirement: volumeLabel, status: "unknown", explanation: `Service present: ${engine.serviceName}. No completion window stated, so SLA feasibility cannot be assessed.` });
  } else {
    rows.push({
      requirement: volumeLabel,
      status: "partially_met",
      explanation: `Service present: ${engine.serviceName} (${PARALLELISM_NOTE[kind] ?? "scales horizontally"}). Capacity model: ${describeCapacity(cap)} Throughput is modelled, not measured — validate with a representative day before treating the SLA as met.`,
    });
  }

  const allocation = allocateDatasets(variant, data.datasets);
  for (const ds of data.datasets) {
    const label =
      ds.kind === "failed"
        ? "Failed records stored separately"
        : `${ds.kind === "raw" ? "Raw" : "Processed"} data retained ${ds.retentionDays} days${ds.retentionBasis === "assumed" ? " (assumed)" : ""}`;
    const storeId = [...allocation.entries()].find(([, kinds]) => kinds.includes(ds.kind))?.[0];
    const store = variant.components.find((c) => c.id === storeId);
    if (!store) {
      rows.push({ requirement: label, status: "not_met", explanation: "No object storage is mapped for this dataset." });
      continue;
    }
    if (ds.kind === "failed") {
      const separated = failedRecordsSeparated(store);
      rows.push({
        requirement: label,
        status: separated ? "met" : "partially_met",
        explanation: separated
          ? `Configured: ${store.serviceName} holds failed records in a separate prefix/container.`
          : `Service present: ${store.serviceName}, but the design does not name a separate location for failed records.`,
      });
      continue;
    }
    const configured = retentionConfigured(store);
    rows.push({
      requirement: label,
      status: configured ? "met" : "partially_met",
      explanation: configured
        ? `Configured: ${store.serviceName} with lifecycle/retention rules (${formatGb(ds.dailyGb.mid * ds.retentionDays)} at full retention).`
        : `Service present: ${store.serviceName}, but no lifecycle/retention rule is configured in the design; the cost model assumes one (${formatGb(ds.dailyGb.mid * ds.retentionDays)} at full retention).`,
    });
  }

  if (data.peakQueryUsers) {
    const label = `Peak ${data.peakQueryUsers.min}–${data.peakQueryUsers.max} concurrent analyst queries`;
    const engines = variant.components.filter((c) =>
      ["query-scan", "warehouse", "warehouse-provisioned"].includes(findPricing(variant.provider, c.serviceId)?.usageKind ?? ""),
    );
    rows.push(
      engines.length === 0
        ? { requirement: label, status: "not_met", explanation: "No query engine or warehouse is mapped for analysts." }
        : {
            requirement: label,
            status: "partially_met",
            explanation: `Service present: ${engines.map((e) => e.serviceName).join(", ")}, priced for the stated peak. Query latency at peak depends on partitioning and data layout and is not verified.`,
          },
    );
  }
  return rows;
}

export function volumeCoverageRows(
  requirements: RequirementsModel,
  variant: ArchitectureVariant,
): CoverageRow[] {
  const dataRows = dataPipelineRows(requirements, variant);
  if (dataRows.length > 0) return dataRows;
  const metrics = requirements.workloadMetrics;
  if (!metrics) {
    if (requirements.expectedUsers?.monthlyActiveUsers !== undefined) {
      return [
        evaluateStatedVolume(
          requirements,
          variant,
          "monthlyActiveUsers",
          requirements.expectedUsers.monthlyActiveUsers,
        ),
      ];
    }
    return [];
  }

  const rows: CoverageRow[] = [];
  for (const [key, value] of Object.entries(metrics)) {
    if (
      key === "statedInDescription" ||
      (NON_THROUGHPUT_METRIC_KEYS.has(key) && key !== "monthlyHttpRequests") ||
      typeof value !== "number" ||
      value <= 0
    ) {
      continue;
    }
    rows.push(evaluateStatedVolume(requirements, variant, key, value));
  }

  if (
    rows.length === 0 &&
    requirements.expectedUsers?.monthlyActiveUsers !== undefined
  ) {
    rows.push(
      evaluateStatedVolume(
        requirements,
        variant,
        "monthlyActiveUsers",
        requirements.expectedUsers.monthlyActiveUsers,
      ),
    );
  }
  return rows;
}

export function explicitRequirementAlreadyCovered(
  explicit: string,
  requirements: RequirementsModel,
): boolean {
  if (
    buildDataWorkloadContext(requirements.workloadProfile) &&
    /retain|retention|\b[GT]B\b|concurren|within \d+ hours|budget|analysts?|dashboard users|failed records/i.test(explicit)
  ) {
    return true;
  }
  const numbers = explicit.match(/\d[\d,]*/g);
  if (!numbers?.length) {
    return false;
  }
  const values = numbers.map((n) => Number(n.replace(/,/g, "")));
  for (const { value } of listStatedNumericMetrics(requirements)) {
    if (values.includes(value)) {
      return true;
    }
  }
  return false;
}