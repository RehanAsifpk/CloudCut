import { profileQuantity, profileValue, type WorkloadProfile } from "./workload-quantities";

export type TransformComplexity = "low" | "medium" | "high";

export type Range = { low: number; mid: number; high: number };

export type ProcessingCapacityModel = {
  dataPerRunGb: number;
  runsPerMonth: number;
  runsSource: "stated" | "derived" | "assumed";
  windowHours?: number;
  /** Fraction of the window the job may use; the rest is headroom for retries and late files. */
  targetFraction: number;
  complexity: TransformComplexity;
  complexitySource: "stated" | "assumed";
  /** Sustained transform throughput per vCPU, MB/s (low = slow/pessimistic). */
  mbPerSecPerVcpu: Range;
  retryOverhead: Range;
  /** vCPU-hours of transform work per run (low = optimistic). */
  vcpuHoursPerRun: Range;
  /** Minimum parallel vCPU to finish inside targetFraction × window (low = optimistic). */
  minParallelVcpu?: Range;
  feasibility: "feasible_with_parallelism" | "unknown_window" | "needs_validation";
  externalApiBound: boolean;
  assumptions: string[];
  unknowns: string[];
};

const THROUGHPUT_BY_COMPLEXITY: Record<TransformComplexity, Range> = {
  low: { low: 12, mid: 20, high: 30 },
  medium: { low: 4, mid: 7, high: 12 },
  high: { low: 1.5, mid: 3, high: 5 },
};

const RETRY_OVERHEAD: Range = { low: 1.1, mid: 1.2, high: 1.3 };
const TARGET_FRACTION = 0.7;

function complexityFrom(profile: WorkloadProfile): { complexity: TransformComplexity; source: "stated" | "assumed" } {
  const words = profileQuantity(profile, "transformationSignals")?.source ?? "";
  if (/joins?|deduplicat|machine learning|\bml\b|heavy|complex/.test(words)) return { complexity: "high", source: "stated" };
  if (/clean|validat|transform|pars|enrich|aggregat/.test(words)) return { complexity: "medium", source: "stated" };
  if (/simple|light/.test(words)) return { complexity: "low", source: "stated" };
  return { complexity: "medium", source: "assumed" };
}

/**
 * Capacity model for a batch pipeline. Returns undefined when the brief states no data volume, so callers
 * never claim an SLA is met without one.
 */
export function buildProcessingCapacity(profile: WorkloadProfile | undefined): ProcessingCapacityModel | undefined {
  if (!profile) return undefined;
  const daily = profileValue(profile, "dataIngestDaily");
  if (daily === undefined) return undefined;

  const runsPerDayQ = profileQuantity(profile, "runsPerDay");
  const runsPerDay = runsPerDayQ?.value ?? 1;
  const runsSource = runsPerDayQ ? "stated" : "assumed";
  const dataPerRunGb = daily / runsPerDay;
  const windowHours = profileValue(profile, "processingWindowHours");
  const { complexity, source } = complexityFrom(profile);
  const tp = THROUGHPUT_BY_COMPLEXITY[complexity];
  const mb = dataPerRunGb * 1000;

  const vcpuHoursPerRun: Range = {
    low: (mb / tp.high / 3600) * RETRY_OVERHEAD.low,
    mid: (mb / tp.mid / 3600) * RETRY_OVERHEAD.mid,
    high: (mb / tp.low / 3600) * RETRY_OVERHEAD.high,
  };
  const target = windowHours !== undefined ? windowHours * TARGET_FRACTION : undefined;
  const minParallelVcpu: Range | undefined =
    target !== undefined
      ? {
          low: Math.max(1, Math.ceil(vcpuHoursPerRun.low / target)),
          mid: Math.max(1, Math.ceil(vcpuHoursPerRun.mid / target)),
          high: Math.max(1, Math.ceil(vcpuHoursPerRun.high / target)),
        }
      : undefined;
  const externalApiBound = profileValue(profile, "externalApiSources") !== undefined;

  const assumptions = [
    `Transform throughput ${tp.low}–${tp.high} MB/s per vCPU (${complexity} complexity${source === "assumed" ? ", assumed — not stated" : ", from the transformation steps described"}).`,
    `Retry/reprocessing overhead ${RETRY_OVERHEAD.low}–${RETRY_OVERHEAD.high}× on top of one clean pass.`,
    ...(target !== undefined ? [`Job sized to finish within ${Math.round(TARGET_FRACTION * 100)}% of the ${windowHours}-hour window (${target.toFixed(1)} h), leaving headroom for retries and late files.`] : []),
    ...(runsSource === "assumed" ? ["Run frequency not stated — one run per day assumed."] : []),
  ];
  const unknowns = [
    ...(profileValue(profile, "avgFileSizeMb") === undefined ? ["File count and size per run (small files reduce throughput)"] : []),
    ...(source === "assumed" ? ["Transformation complexity"] : []),
    ...(externalApiBound ? ["External API rate limits — collection from partner APIs may be bound by provider quotas, not cloud compute"] : []),
    "Worker CPU/memory profile and framework efficiency must be validated with a representative day of data",
  ];

  return {
    dataPerRunGb,
    runsPerMonth: runsPerDay * 30,
    runsSource,
    windowHours,
    targetFraction: TARGET_FRACTION,
    complexity,
    complexitySource: source,
    mbPerSecPerVcpu: tp,
    retryOverhead: RETRY_OVERHEAD,
    vcpuHoursPerRun,
    minParallelVcpu,
    feasibility: windowHours === undefined ? "unknown_window" : externalApiBound || source === "assumed" ? "needs_validation" : "feasible_with_parallelism",
    externalApiBound,
    assumptions,
    unknowns,
  };
}

export function describeCapacity(model: ProcessingCapacityModel): string {
  const v = model.vcpuHoursPerRun;
  const base = `${model.dataPerRunGb.toFixed(0)} GB per run needs ≈${v.low.toFixed(1)}–${v.high.toFixed(1)} vCPU-hours of transform work (mid ${v.mid.toFixed(1)})`;
  if (!model.minParallelVcpu || model.windowHours === undefined) {
    return `${base}; no completion window stated, so SLA feasibility cannot be assessed.`;
  }
  const p = model.minParallelVcpu;
  return `${base}; finishing inside ${(model.windowHours * model.targetFraction).toFixed(1)} h of the ${model.windowHours}-hour window requires ≥${p.low}–${p.high} vCPU running in parallel (mid ${p.mid}).${model.externalApiBound ? " Collection from external APIs may be rate-limited independently of compute." : ""}`;
}
