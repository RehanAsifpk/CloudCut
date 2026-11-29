import type { RequirementsModel } from "@/src/types";

const DAYS_PER_MONTH = 30;

/** Size, rate and channel metrics: meaningful for costing but never the primary work-unit throughput. */
export const NON_THROUGHPUT_METRIC_KEYS = new Set([
  "estimatedApiCallsPerMonth",
  "statedInDescription",
  "monthlyHttpRequests",
  "peakRequestsPerSecond",
  "storedDataGb",
  "databaseSizeGb",
  "dailyDataVolumeGb",
  "monthlyDataVolumeGb",
  "monthlyEgressGb",
  "avgProcessingSecondsPerUnit",
  "avgJobMinutes",
  "avgFileSizeMb",
  "monthlyEmails",
  "avgInputTokens",
  "avgOutputTokens",
  "connectedDevices",
  "messagesPerDevicePerDay",
  "monthlyAudioMinutes",
]);

const THROUGHPUT_SKIP_KEYS = NON_THROUGHPUT_METRIC_KEYS;
const NON_THROUGHPUT_PATTERN = /(Gb|Mb|Tb|Seconds|Minutes|Tokens|PerSecond|PerDay|Devices|Ms)$/;

/** Canonical throughput keys checked first; any other positive numeric workloadMetrics field may follow. */
const CANONICAL_THROUGHPUT_KEYS = ["monthlyJobRuns", "monthlyWorkUnits"] as const;

export type StatedThroughput = {
  value: number;
  metricKey: string;
  source: "stated";
};

export function humanizeWorkloadMetricKey(key: string): string {
  return key
    .replace(/([A-Z])/g, " $1")
    .replace(/^monthly /i, "monthly ")
    .trim();
}

/** Async/batch-style processing from requirements flags, not project keywords. */
export function isAsyncWorkload(requirements: RequirementsModel): boolean {
  if (requirements.requirements?.backgroundJobs) {
    return true;
  }
  const patterns = requirements.processingPatterns ?? [];
  return patterns.some((p) =>
    /batch|scheduled|event|async|queue|worker|pipeline/i.test(p),
  );
}

export function listStatedNumericMetrics(
  requirements: RequirementsModel,
): Array<{ key: string; value: number }> {
  const m = requirements.workloadMetrics;
  if (!m) {
    return [];
  }
  const out: Array<{ key: string; value: number }> = [];
  for (const key of Object.keys(m)) {
    if (key === "statedInDescription") {
      continue;
    }
    const value = (m as Record<string, unknown>)[key];
    if (typeof value === "number" && value > 0) {
      out.push({ key, value });
    }
  }
  if (requirements.expectedUsers.monthlyActiveUsers !== undefined) {
    out.push({
      key: "monthlyActiveUsers",
      value: requirements.expectedUsers.monthlyActiveUsers,
    });
  }
  return out;
}

export function resolveStatedThroughput(
  requirements: RequirementsModel,
): StatedThroughput | undefined {
  const m = requirements.workloadMetrics;
  if (!m) {
    return undefined;
  }

  for (const key of CANONICAL_THROUGHPUT_KEYS) {
    const v = (m as Record<string, unknown>)[key];
    if (typeof v === "number" && v > 0) {
      return { value: v, metricKey: key, source: "stated" };
    }
  }

  const extraKeys = Object.keys(m)
    .filter(
      (k) =>
        !THROUGHPUT_SKIP_KEYS.has(k) &&
        !NON_THROUGHPUT_PATTERN.test(k) &&
        !CANONICAL_THROUGHPUT_KEYS.includes(k as typeof CANONICAL_THROUGHPUT_KEYS[number]),
    )
    .sort();

  for (const key of extraKeys) {
    const v = (m as Record<string, unknown>)[key];
    if (typeof v === "number" && v > 0) {
      return { value: v, metricKey: key, source: "stated" };
    }
  }

  return undefined;
}

export function primaryMonthlyThroughput(
  requirements: RequirementsModel,
): number | undefined {
  return resolveStatedThroughput(requirements)?.value;
}

/**
 * Time-basis-aware conversions of a metric. A monthly value gets a daily average; a daily value gets a
 * monthly total. Values without a time basis in their key (users, sizes) get no conversion.
 */
export function derivedRates(key: string, value: number): Record<string, number> {
  if (/^monthly|PerMonth$/.test(key)) {
    return { [`${key}AveragePerDay`]: round2(value / DAYS_PER_MONTH) };
  }
  if (/^daily|PerDay$/.test(key)) {
    return { [`${key.replace(/^daily/, "monthly").replace(/PerDay$/, "PerMonth")}Derived`]: round2(value * DAYS_PER_MONTH) };
  }
  if (/^hourly|PerHour$/.test(key)) {
    return { [`${key}AveragePerDay`]: round2(value * 24) };
  }
  return {};
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}