import { buildProcessingCapacity, type ProcessingCapacityModel, type Range } from "@/lib/processing-capacity";
import { formatGb, profileQuantity, profileValue, type WorkloadProfile } from "@/lib/workload-quantities";
import type { ArchitectureVariant } from "@/src/types";

import { findPricing } from "./load-pricing";

type VariantComponent = ArchitectureVariant["components"][number];

export type DatasetKind = "raw" | "processed" | "failed";

export type Dataset = {
  kind: DatasetKind;
  dailyGb: Range;
  retentionDays: number;
  sizeBasis: "stated" | "derived" | "assumed";
  retentionBasis: "stated" | "derived" | "assumed";
};

export type DataWorkloadContext = {
  dailyIngestGb: number;
  datasets: Dataset[];
  compressionRatio?: number;
  avgObjectMb: number;
  avgObjectAssumed: boolean;
  capacity?: ProcessingCapacityModel;
  runsPerMonth: number;
  processedDailyGb: Range;
  analysts: number;
  dashboardUsers: number;
  peakQueryUsers?: { min: number; max: number };
  externalApis: boolean;
  notes: string[];
};

/** Lifecycle used for retention-heavy datasets: hot for 30 days, cool until day 90, cold afterwards. */
export const LIFECYCLE = { hotDays: 30, coolUntilDays: 90 } as const;
const ASSUMED_OBJECT_MB = 128;
const ASSUMED_RETENTION_DAYS = 365;
const WORKING_DAYS = 22;

function rangeOf(q: { value?: number; min?: number; max?: number } | undefined, fallback: number): Range {
  const mid = q?.value ?? fallback;
  return { low: q?.min ?? mid, mid, high: q?.max ?? mid };
}

function scale(r: Range, f: number): Range {
  return { low: r.low * f, mid: r.mid * f, high: r.high * f };
}

export function buildDataWorkloadContext(profile: WorkloadProfile | undefined): DataWorkloadContext | undefined {
  if (!profile) return undefined;
  const daily = profileValue(profile, "dataIngestDaily");
  if (daily === undefined) return undefined;
  const notes: string[] = [];

  const rawRetQ = profileQuantity(profile, "rawRetentionDays");
  const rawRetention = rawRetQ?.value ?? ASSUMED_RETENTION_DAYS;
  if (!rawRetQ) notes.push(`Raw retention not stated — ${ASSUMED_RETENTION_DAYS} days assumed for pricing.`);
  const datasets: Dataset[] = [
    {
      kind: "raw",
      dailyGb: { low: daily, mid: daily, high: daily },
      retentionDays: rawRetention,
      sizeBasis: profileQuantity(profile, "dataIngestDaily")?.basis === "stated" ? "stated" : "derived",
      retentionBasis: rawRetQ ? (rawRetQ.basis === "stated" ? "stated" : "derived") : "assumed",
    },
  ];

  const ratioQ = profileQuantity(profile, "processedToRawRatio");
  const processedDailyGb = ratioQ ? scale(rangeOf(ratioQ, 0.5), daily) : { low: 0, mid: 0, high: 0 };
  const procRetQ = profileQuantity(profile, "processedRetentionDays");
  if (ratioQ) {
    datasets.push({
      kind: "processed",
      dailyGb: processedDailyGb,
      retentionDays: procRetQ?.value ?? rawRetention,
      sizeBasis: ratioQ.basis === "assumed" ? "assumed" : "derived",
      retentionBasis: procRetQ ? (procRetQ.basis === "stated" ? "stated" : "derived") : "assumed",
    });
  }
  const failedQ = profileQuantity(profile, "failedToRawRatio");
  if (failedQ) {
    const failedRet = profileQuantity(profile, "failedRetentionDays");
    datasets.push({
      kind: "failed",
      dailyGb: scale(rangeOf(failedQ, 0.01), daily),
      retentionDays: failedRet?.value ?? rawRetention,
      sizeBasis: "assumed",
      retentionBasis: failedRet?.basis === "stated" ? "stated" : "assumed",
    });
  }

  const objQ = profileValue(profile, "avgFileSizeMb");
  const concurrency = profileQuantity(profile, "peakConcurrentQueryUsers");
  const capacity = buildProcessingCapacity(profile);
  return {
    dailyIngestGb: daily,
    datasets,
    compressionRatio: profileValue(profile, "compressionRatio"),
    avgObjectMb: objQ ?? ASSUMED_OBJECT_MB,
    avgObjectAssumed: objQ === undefined,
    capacity,
    runsPerMonth: capacity?.runsPerMonth ?? 30,
    processedDailyGb,
    analysts: profileValue(profile, "analysts") ?? 0,
    dashboardUsers: profileValue(profile, "dashboardUsers") ?? 0,
    peakQueryUsers: concurrency ? { min: concurrency.min ?? concurrency.value ?? 0, max: concurrency.max ?? concurrency.value ?? 0 } : undefined,
    externalApis: profileValue(profile, "externalApiSources") !== undefined,
    notes,
  };
}

// ---------- storage allocation & lifecycle ----------

const DATASET_MATCH: Array<[RegExp, DatasetKind]> = [
  [/\b(fail\w*|error|reject\w*|quarantin\w*|dead[- ]?letter|dlq|invalid)\b/i, "failed"],
  [/\b(processed|curated|clean\w*|transformed|silver|gold|output|serving|analytics[- ]ready|warehouse)\b/i, "processed"],
  [/\b(raw|landing|ingest\w*|bronze|source|staging|drop)\b/i, "raw"],
];

function componentText(c: VariantComponent): string {
  return `${c.logicalComponentId} ${c.purpose} ${c.serviceName}`;
}

function usageKindOf(variant: ArchitectureVariant, c: VariantComponent): string | undefined {
  return findPricing(variant.provider, c.serviceId)?.usageKind;
}

/** Assigns each dataset to exactly one object-storage component; unmatched datasets go to the first (primary) store. */
export function allocateDatasets(variant: ArchitectureVariant, datasets: Dataset[]): Map<string, DatasetKind[]> {
  const stores = variant.components.filter((c) => usageKindOf(variant, c) === "object-storage");
  const out = new Map<string, DatasetKind[]>();
  if (stores.length === 0) return out;
  for (const s of stores) out.set(s.id, []);
  for (const ds of datasets) {
    const match = stores.find((s) => DATASET_MATCH.some(([re, kind]) => kind === ds.kind && re.test(componentText(s))));
    out.get((match ?? stores[0]!).id)!.push(ds.kind);
  }
  return out;
}

export function hasArchiveComponent(variant: ArchitectureVariant): boolean {
  return variant.components.some((c) => usageKindOf(variant, c) === "archive-storage");
}

type TierGb = { hot: number; cool: number; cold: number };

function tiersAt(dailyGb: number, retentionDays: number, ageDays: number, compression = 1): TierGb {
  const held = Math.min(retentionDays, ageDays);
  const hot = Math.min(held, LIFECYCLE.hotDays);
  const cool = Math.max(0, Math.min(held, LIFECYCLE.coolUntilDays) - LIFECYCLE.hotDays);
  const cold = Math.max(0, held - LIFECYCLE.coolUntilDays);
  return { hot: (dailyGb * hot) / compression, cool: (dailyGb * cool) / compression, cold: (dailyGb * cold) / compression };
}

export type StorageScenario = { dims: Record<string, number>; storedGb: number };

/** Steady-state usage for the datasets on one object store; archived cold data is excluded (billed on the archive store). */
export function objectStoreUsage(
  data: DataWorkloadContext,
  kinds: DatasetKind[],
  archiveCold: boolean,
  pick: keyof Range,
  retrieval: { cool: number; cold: number },
  ageDays?: number,
): StorageScenario {
  const dims: Record<string, number> = {
    storageGb: 0,
    coolStorageGb: 0,
    coldStorageGb: 0,
    coolTransitionRequests: 0,
    coldTransitionRequests: 0,
    coolRetrievalGb: 0,
    coldRetrievalGb: 0,
    writeRequests: 0,
    readRequests: 0,
  };
  let storedGb = 0;
  for (const ds of data.datasets.filter((d) => kinds.includes(d.kind))) {
    const daily = ds.dailyGb[pick];
    const t = tiersAt(daily, ds.retentionDays, ageDays ?? ds.retentionDays, data.compressionRatio ?? 1);
    const toArchive = archiveCold && ds.kind !== "processed";
    dims.storageGb += t.hot;
    dims.coolStorageGb += t.cool;
    if (!toArchive) dims.coldStorageGb += t.cold;
    storedGb += t.hot + t.cool + (toArchive ? 0 : t.cold);
    const objectsPerMonth = ((daily * 1000) / data.avgObjectMb) * 30;
    dims.writeRequests += objectsPerMonth;
    dims.readRequests += objectsPerMonth * 3;
    if (ds.retentionDays > LIFECYCLE.hotDays) dims.coolTransitionRequests += objectsPerMonth;
    if (ds.retentionDays > LIFECYCLE.coolUntilDays && !toArchive) dims.coldTransitionRequests += objectsPerMonth;
    dims.coolRetrievalGb += t.cool * retrieval.cool;
    if (!toArchive) dims.coldRetrievalGb += t.cold * retrieval.cold;
  }
  return { dims, storedGb };
}

export function archiveUsage(data: DataWorkloadContext, pick: keyof Range): number {
  return data.datasets
    .filter((d) => d.kind !== "processed")
    .reduce((s, d) => s + tiersAt(d.dailyGb[pick], d.retentionDays, d.retentionDays, data.compressionRatio ?? 1).cold, 0);
}

export const RETRIEVAL: Record<keyof Range, { cool: number; cold: number }> = {
  low: { cool: 0, cold: 0 },
  mid: { cool: 0.02, cold: 0.005 },
  high: { cool: 0.1, cold: 0.05 },
};

export function steadyStateMonth(data: DataWorkloadContext): number {
  return Math.ceil(Math.max(...data.datasets.map((d) => d.retentionDays)) / 30);
}

export function describeDatasets(data: DataWorkloadContext): string[] {
  return data.datasets.map((d) => {
    const total = { low: d.dailyGb.low * d.retentionDays, high: d.dailyGb.high * d.retentionDays, mid: d.dailyGb.mid * d.retentionDays };
    const size = total.low === total.high ? formatGb(total.mid) : `${formatGb(total.low)}–${formatGb(total.high)} (mid ${formatGb(total.mid)})`;
    const daily = d.dailyGb.low === d.dailyGb.high ? `${formatGb(d.dailyGb.mid)}/day` : `${formatGb(d.dailyGb.low)}–${formatGb(d.dailyGb.high)}/day`;
    return `${d.kind} data: ${daily} × ${d.retentionDays} days retention (${d.retentionBasis}) = ${size} at full retention${data.compressionRatio ? `, ÷${data.compressionRatio} compression` : ", uncompressed"}`;
  });
}

// ---------- processing engines ----------

const ENGINE_PRIORITY = ["spark", "etl", "batch-containers", "batch-vm", "containers", "functions"];

function isWorkerish(c: VariantComponent): boolean {
  return /worker|job|batch|etl|transform|process|pipeline|spark|clean|validat|ingest|collect/i.test(componentText(c));
}

/** The single component that carries the transform workload (avoids billing the same 200 GB twice). */
export function primaryTransformComponent(variant: ArchitectureVariant): VariantComponent | undefined {
  for (const kind of ENGINE_PRIORITY) {
    const hit = variant.components.find(
      (c) => usageKindOf(variant, c) === kind && (kind === "spark" || kind === "etl" || kind.startsWith("batch") || isWorkerish(c)),
    );
    if (hit) return hit;
  }
  return undefined;
}

export type EngineUsage = {
  dims: Record<string, number>;
  lowDims: Record<string, number>;
  highDims: Record<string, number>;
  assumptions: Record<string, number | string | null>;
  warnings: string[];
  basis: string;
};

const SPARK_OVERHEAD = 1.25;
const CONTAINER_OVERHEAD = 1.1;
const DBU_PER_VCPU_HOUR: Range = { low: 0.35, mid: 0.5, high: 0.75 };
const IO_MB_PER_SEC_PER_VCPU = 20;
const ADF_DIU_MB_PER_SEC: Range = { low: 20, mid: 10, high: 5 };

function byRange(fn: (pick: keyof Range) => Record<string, number>): { dims: Record<string, number>; lowDims: Record<string, number>; highDims: Record<string, number> } {
  return { dims: fn("mid"), lowDims: fn("low"), highDims: fn("high") };
}

/**
 * Usage for a processing component. The primary transform engine carries the transform vCPU-hours;
 * other workers only carry I/O-bound collection/transfer work.
 */
export function engineUsage(
  variant: ArchitectureVariant,
  component: VariantComponent,
  usageKind: string,
  data: DataWorkloadContext,
  skuVcpu?: number,
): EngineUsage | undefined {
  const cap = data.capacity;
  if (!cap) return undefined;
  const runs = data.runsPerMonth;
  const primary = primaryTransformComponent(variant)?.id === component.id;
  const isAzure = variant.provider === "azure";
  const transferVcpuH = ((cap.dataPerRunGb * 1000) / IO_MB_PER_SEC_PER_VCPU / 3600) * runs;
  const objectsPerMonth = ((data.dailyIngestGb * 1000) / data.avgObjectMb) * 30;
  const warnings: string[] = [];
  const v = cap.vcpuHoursPerRun;
  const capacityNote = cap.minParallelVcpu ? `${cap.minParallelVcpu.low}–${cap.minParallelVcpu.high} vCPU in parallel to meet the window` : "no window stated";

  if (usageKind === "spark") {
    if (!primary) return undefined;
    if (isAzure) {
      const r = byRange((p) => ({ capacityUnitHours: v[p] * SPARK_OVERHEAD * DBU_PER_VCPU_HOUR[p] * runs }));
      return {
        ...r,
        assumptions: { transformVcpuHoursPerRun: round(v.mid), dbuPerVcpuHour: DBU_PER_VCPU_HOUR.mid, sparkOverhead: SPARK_OVERHEAD, runsPerMonth: runs, parallelism: capacityNote },
        warnings: ["DBU emission per vCPU-hour for serverless jobs is assumed (0.35–0.75); validate with a pilot run."],
        basis: `${runs} runs × ${round(v.mid)} vCPU-h × ${SPARK_OVERHEAD} Spark overhead × ${DBU_PER_VCPU_HOUR.mid} DBU/vCPU-h`,
      };
    }
    const r = byRange((p) => ({ vcpuHours: v[p] * SPARK_OVERHEAD * runs, memoryGbHours: v[p] * SPARK_OVERHEAD * runs * 4 }));
    return {
      ...r,
      assumptions: { transformVcpuHoursPerRun: round(v.mid), memoryGbPerVcpu: 4, sparkOverhead: SPARK_OVERHEAD, runsPerMonth: runs, parallelism: capacityNote },
      warnings,
      basis: `${runs} runs × ${round(v.mid)} vCPU-h × ${SPARK_OVERHEAD} driver/start-up overhead`,
    };
  }

  if (usageKind === "etl") {
    if (isAzure) {
      const copy = (p: keyof Range) => ((cap.dataPerRunGb * 1000) / ADF_DIU_MB_PER_SEC[p] / 3600) * runs;
      const activities = runs * 6;
      if (primary) {
        const r = byRange((p) => ({
          capacityUnitHours: copy(p),
          activityRuns: activities,
          vcoreHours: (Math.max(8 * 0.25, v[p] * SPARK_OVERHEAD) + (8 * 5) / 60) * runs,
        }));
        return {
          ...r,
          assumptions: { copyDiuHoursPerRun: round(copy("mid") / runs), dataFlowVcoreHoursPerRun: round(r.dims.vcoreHours! / runs), activityRunsPerRun: 6, runsPerMonth: runs, parallelism: capacityNote },
          warnings: ["Mapping data flow cluster minimum is 8 vCores plus ~5 minutes start-up per run."],
          basis: `copy ${cap.dataPerRunGb.toFixed(0)} GB/run at ~10 MB/s per DIU + data flow vCore-hours from the capacity model`,
        };
      }
      const r = byRange((p) => ({ capacityUnitHours: copy(p), activityRuns: activities }));
      return {
        ...r,
        assumptions: { copyDiuHoursPerRun: round(copy("mid") / runs), activityRunsPerRun: 6, role: "ingestion + orchestration (transforms run elsewhere)" },
        warnings: [],
        basis: `copy activity for ${cap.dataPerRunGb.toFixed(0)} GB/run + 6 activities per run`,
      };
    }
    if (!primary) {
      const r = byRange(() => ({ capacityUnitHours: runs * 2 * (10 / 60) }));
      return { ...r, assumptions: { role: "catalog crawler only", dpuPerCrawl: 2, minutesPerCrawl: 10 }, warnings: ["Glue used only for cataloguing (crawler 2 DPU × 10 min per run assumed)."], basis: `${runs} crawls × 2 DPU × 10 min` };
    }
    const r = byRange((p) => ({ capacityUnitHours: Math.max(2 / 60, (v[p] * SPARK_OVERHEAD) / 4) * runs }));
    return {
      ...r,
      assumptions: { transformVcpuHoursPerRun: round(v.mid), vcpuPerDpu: 4, sparkOverhead: SPARK_OVERHEAD, dpuHoursPerRun: round(r.dims.capacityUnitHours! / runs), runsPerMonth: runs, parallelism: capacityNote },
      warnings: [],
      basis: `${runs} runs × ${round(v.mid)} vCPU-h × ${SPARK_OVERHEAD} ÷ 4 vCPU per DPU`,
    };
  }

  const vcpuFor = (p: keyof Range) => (primary ? v[p] * CONTAINER_OVERHEAD * runs : transferVcpuH);
  if (usageKind === "batch-vm") {
    const perNode = skuVcpu ?? 2;
    const r = byRange((p) => ({ instanceHours: vcpuFor(p) / perNode }));
    return {
      ...r,
      assumptions: { vcpuHoursPerMonth: round(vcpuFor("mid")), vcpuPerNode: perNode, role: primary ? "transform workers" : "collection/transfer", parallelism: capacityNote },
      warnings: primary ? ["Containerised/VM workers need explicit partitioning of input files to reach the required parallelism."] : [],
      basis: `${round(vcpuFor("mid"))} vCPU-h ÷ ${perNode} vCPU per node`,
    };
  }
  if (usageKind === "batch-containers" || usageKind === "containers") {
    const r = byRange((p) => ({ vcpuHours: vcpuFor(p), memoryGbHours: vcpuFor(p) * 2, requests: 0 }));
    return {
      ...r,
      assumptions: { vcpuHoursPerMonth: round(vcpuFor("mid")), memoryGbPerVcpu: 2, role: primary ? "transform workers" : "collection/transfer (I/O-bound, 20 MB/s per vCPU)", parallelism: capacityNote },
      warnings: primary ? ["Containerised workers need explicit partitioning of input files to reach the required parallelism; no Spark-style shuffle for joins."] : [],
      basis: primary ? `${runs} runs × ${round(v.mid)} vCPU-h × ${CONTAINER_OVERHEAD}` : `${round(transferVcpuH)} vCPU-h of I/O-bound transfer`,
    };
  }
  if (usageKind === "functions") {
    const seconds = (p: keyof Range) => vcpuFor(p) * 3600;
    const memGb = primary ? 1.769 : 1;
    const r = byRange((p) => ({ requests: objectsPerMonth, gbSeconds: seconds(p) * memGb }));
    if (primary) warnings.push("Functions have a 10–15 minute execution limit; a 200 GB-scale transform must be split into many small invocations.");
    return {
      ...r,
      assumptions: { executionSecondsPerMonth: Math.round(seconds("mid")), memoryGb: memGb, invocationsPerMonth: Math.round(objectsPerMonth), role: primary ? "transform" : "collection/transfer" },
      warnings,
      basis: primary ? "transform vCPU-hours as function GB-seconds (1 vCPU ≈ 1,769 MB)" : "I/O-bound collection at 20 MB/s per invocation",
    };
  }
  return undefined;
}

// ---------- analytics ----------

export type AnalyticsUsage = {
  dims: Record<string, number>;
  lowDims: Record<string, number>;
  highDims: Record<string, number>;
  assumptions: Record<string, number | string | null>;
  warnings: string[];
  basis: string;
  sku?: string;
};

const QUERIES_PER_ANALYST_DAY: Range = { low: 5, mid: 15, high: 30 };
const ANALYST_SCAN_FRACTION: Range = { low: 0.01, mid: 0.1, high: 0.5 };
const DASHBOARD_REFRESH_PER_DAY: Range = { low: 2, mid: 4, high: 12 };
const DASHBOARD_SCAN_FRACTION: Range = { low: 0.002, mid: 0.01, high: 0.05 };
const BUSINESS_HOURS: Range = { low: 6, mid: 10, high: 12 };
const WAREHOUSE_HOT_DAYS = 90;

export function hasAnalyticsAudience(data: DataWorkloadContext): boolean {
  return data.analysts + data.dashboardUsers > 0;
}

/** Serverless scan engines (Athena, Synapse serverless): queries × GB scanned per query. */
export function scanUsage(data: DataWorkloadContext): AnalyticsUsage {
  const processed = data.processedDailyGb.mid > 0 ? data.processedDailyGb.mid : data.dailyIngestGb;
  const tb = (p: keyof Range) => {
    const analystQ = data.analysts * QUERIES_PER_ANALYST_DAY[p] * WORKING_DAYS;
    const dashQ = data.dashboardUsers * 2 * 6 * DASHBOARD_REFRESH_PER_DAY[p] * WORKING_DAYS;
    return (analystQ * processed * ANALYST_SCAN_FRACTION[p] + dashQ * processed * DASHBOARD_SCAN_FRACTION[p]) / 1000;
  };
  const analystQ = data.analysts * QUERIES_PER_ANALYST_DAY.mid * WORKING_DAYS;
  const dashQ = data.dashboardUsers * 2 * 6 * DASHBOARD_REFRESH_PER_DAY.mid * WORKING_DAYS;
  return {
    dims: { dataScannedTb: tb("mid") },
    lowDims: { dataScannedTb: tb("low") },
    highDims: { dataScannedTb: tb("high") },
    assumptions: {
      analystQueriesPerMonth: analystQ,
      dashboardQueriesPerMonth: dashQ,
      queriesPerAnalystPerWorkingDay: `${QUERIES_PER_ANALYST_DAY.low}–${QUERIES_PER_ANALYST_DAY.high} (mid ${QUERIES_PER_ANALYST_DAY.mid}), assumed`,
      gbScannedPerAnalystQuery: `${round(processed * ANALYST_SCAN_FRACTION.low)}–${round(processed * ANALYST_SCAN_FRACTION.high)} (mid ${round(processed * ANALYST_SCAN_FRACTION.mid)}), assumed: partitioned Parquet, 1–50% of one day's processed output`,
      dashboardTiles: "2 dashboards × 6 tiles per dashboard user, assumed",
      dashboardRefreshesPerDay: `${DASHBOARD_REFRESH_PER_DAY.low}–${DASHBOARD_REFRESH_PER_DAY.high}, assumed`,
      workingDaysPerMonth: WORKING_DAYS,
      scannedTbPerMonth: round(tb("mid")),
    },
    warnings: ["Query frequency and data scanned per query are not stated — scan cost is the most uncertain analytics line; partitioning and columnar formats are what keep it low."],
    basis: `${Math.round(analystQ + dashQ).toLocaleString("en-US")} queries/month × assumed scan sizes = ${round(tb("mid"))} TB scanned`,
  };
}

function hotWindowGb(data: DataWorkloadContext, p: keyof Range): number {
  const ds = data.datasets.find((d) => d.kind === "processed") ?? data.datasets[0]!;
  return (ds.dailyGb[p] * Math.min(WAREHOUSE_HOT_DAYS, ds.retentionDays)) / (data.compressionRatio ?? 1);
}

function activeHours(data: DataWorkloadContext, p: keyof Range): number {
  const days = p === "high" ? 30 : WORKING_DAYS;
  const loadHours = data.runsPerMonth * (p === "low" ? 0.25 : p === "mid" ? 0.5 : 1);
  return BUSINESS_HOURS[p] * days + loadHours;
}

/** Redshift Serverless-style warehouse: base RPU × active hours + managed storage for the hot query window. */
export function serverlessWarehouseUsage(data: DataWorkloadContext): AnalyticsUsage {
  const peak = data.peakQueryUsers?.max ?? Math.max(1, Math.ceil((data.analysts + data.dashboardUsers) / 4));
  const baseRpu = peak > 10 ? 16 : 8;
  const fn = (p: keyof Range) => ({ capacityUnitHours: activeHours(data, p) * (p === "high" ? baseRpu * 1.5 : baseRpu), storageGb: hotWindowGb(data, p) });
  return {
    dims: fn("mid"),
    lowDims: fn("low"),
    highDims: fn("high"),
    assumptions: {
      baseRpu,
      peakConcurrentQueryUsers: peak,
      activeHoursPerMonth: round(activeHours(data, "mid")),
      activeHoursBasis: `${BUSINESS_HOURS.mid} business hours × ${WORKING_DAYS} working days + daily load time, assumed`,
      warehouseStorageGb: Math.round(hotWindowGb(data, "mid")),
      warehouseStorageBasis: `last ${WAREHOUSE_HOT_DAYS} days of processed data loaded into the warehouse; older data queried in the lake`,
    },
    warnings: ["Compute bills while any query runs (60-second minimum); scattered queries across the day keep the warehouse active longer."],
    basis: `${baseRpu} RPU × ${round(activeHours(data, "mid"))} active h + ${formatGb(hotWindowGb(data, "mid"))} managed storage`,
  };
}

const DEDICATED_SKUS: Array<{ name: string; concurrentQueries: number }> = [
  { name: "DW100c", concurrentQueries: 4 },
  { name: "DW200c", concurrentQueries: 8 },
  { name: "DW300c", concurrentQueries: 12 },
  { name: "DW500c", concurrentQueries: 20 },
];

/** Provisioned warehouse (Synapse dedicated pool): smallest SKU whose concurrency slots cover the stated peak, paused outside active hours. */
export function provisionedWarehouseUsage(data: DataWorkloadContext): AnalyticsUsage {
  const peak = data.peakQueryUsers?.max ?? Math.max(1, Math.ceil((data.analysts + data.dashboardUsers) / 4));
  const sku = DEDICATED_SKUS.find((s) => s.concurrentQueries >= peak) ?? DEDICATED_SKUS[DEDICATED_SKUS.length - 1]!;
  const fn = (p: keyof Range) => ({ instanceHours: activeHours(data, p), storageGb: hotWindowGb(data, p) });
  return {
    dims: fn("mid"),
    lowDims: fn("low"),
    highDims: fn("high"),
    sku: sku.name,
    assumptions: {
      sku: sku.name,
      concurrentQuerySlots: sku.concurrentQueries,
      peakConcurrentQueryUsers: peak,
      resumedHoursPerMonth: round(activeHours(data, "mid")),
      pauseSchedule: "paused outside business hours and load windows (assumed)",
      warehouseStorageGb: Math.round(hotWindowGb(data, "mid")),
    },
    warnings: ["If the pool is never paused it bills 730 h/month."],
    basis: `${sku.name} (${sku.concurrentQueries} concurrent queries ≥ peak ${peak}) × ${round(activeHours(data, "mid"))} resumed h`,
  };
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
