import {
  isAsyncWorkload,
  listStatedNumericMetrics,
  type StatedThroughput,
  resolveStatedThroughput,
} from "@/lib/workload-metrics";
import { profileValue } from "@/lib/workload-quantities";
import type { RequirementsModel } from "@/src/types";

import { buildDataWorkloadContext, type DataWorkloadContext } from "./data-workload";

/** Requests per active user per month when only MAU is known (~10 sessions × 30 API calls). */
export const REQUESTS_PER_ACTIVE_USER = 300;
/** Assumed MAU ÷ DAU when only daily actives are stated (DAU/MAU ≈ 33%). */
const DAU_TO_MAU = 3;

export type ValueSource = "stated" | "derived" | "assumed";

export type WorkloadUsageContext = {
  async: boolean;
  throughput?: StatedThroughput;
  /** Outbound third-party API calls per month, when stated. */
  apiCallsPerMonth?: number;
  mau?: number;
  mauSource: "stated" | "assumed" | "unknown";
  /** Named platform users (analysts, dashboard users, engineers) — not monthly active app users. */
  namedUsers?: number;
  /** Present when the brief states a recurring data volume (batch/analytics pipelines). */
  data?: DataWorkloadContext;
  peakConcurrent: number;
  peakSource: "stated" | "derived";
  burstyFactor: number;
  /** Inbound HTTP/API requests per month served by the system. */
  httpRequestsPerMonth: number;
  httpRequestsSource: ValueSource | "none";
  storedDataGb: number;
  storedDataSource: ValueSource;
  databaseSizeGb: number;
  databaseSizeSource: ValueSource;
  /** Data ingested/processed per month (files, events, exports). */
  monthlyDataVolumeGb?: number;
  monthlyJobRuns?: number;
  monthlyEmails?: number;
  monthlyEmailsSource: ValueSource | "none";
  unknowns: string[];
  metric: (key: string) => number | undefined;
};

export function buildWorkloadUsageContext(
  requirements: RequirementsModel,
): WorkloadUsageContext {
  const async = isAsyncWorkload(requirements);
  const throughput = resolveStatedThroughput(requirements);
  const m = (requirements.workloadMetrics ?? {}) as Record<string, unknown>;
  const metric = (key: string): number | undefined => {
    const v = m[key];
    return typeof v === "number" && v > 0 ? v : undefined;
  };
  const flags = requirements.requirements;

  const apiCallsPerMonth = metric("estimatedApiCallsPerMonth");
  const unknowns: string[] = [];

  if (async && !throughput) {
    unknowns.push("Monthly processing volume not stated in workloadMetrics");
  }
  if (async && apiCallsPerMonth === undefined) {
    unknowns.push("External API calls per work item unknown");
  }
  if (async && throughput && metric("avgProcessingSecondsPerUnit") === undefined) {
    unknowns.push(
      "Average processing duration and operations per work item not specified",
    );
    unknowns.push("Peak batch size and concurrency not specified");
  }

  const profile = requirements.workloadProfile;
  const data = buildDataWorkloadContext(profile);
  const registered = profileValue(profile, "registeredUsers");
  let mau: number | undefined;
  let mauSource: WorkloadUsageContext["mauSource"] = "unknown";
  if (requirements.expectedUsers.monthlyActiveUsers !== undefined) {
    mau = requirements.expectedUsers.monthlyActiveUsers;
    mauSource = "stated";
  } else if (requirements.expectedUsers.dailyActiveUsers !== undefined) {
    const dau = requirements.expectedUsers.dailyActiveUsers;
    mau = registered !== undefined ? Math.max(dau, Math.min(registered, dau * DAU_TO_MAU)) : dau * DAU_TO_MAU;
    mauSource = "assumed";
    unknowns.push(
      `Monthly active users not stated — assumed ${mau} (daily active × ${DAU_TO_MAU}${registered !== undefined ? `, capped at ${registered} registered users` : ""})`,
    );
  } else if (registered !== undefined) {
    mau = registered;
    mauSource = "assumed";
    unknowns.push(`Monthly active users not stated — all ${registered} registered users assumed active (upper bound)`);
  } else if (!async && !data) {
    unknowns.push("Interactive user volume not stated");
  }
  const namedUsers =
    (profileValue(profile, "namedAnalyticsUsers") ?? 0) + (profileValue(profile, "dataEngineers") ?? 0) + (profileValue(profile, "admins") ?? 0);

  const peakConcurrent =
    requirements.expectedUsers.peakConcurrentUsers ??
    (mau !== undefined ? Math.max(5, Math.round(mau / 200)) : 5);
  const peakSource: "stated" | "derived" =
    requirements.expectedUsers.peakConcurrentUsers !== undefined
      ? "stated"
      : "derived";
  const burstyFactor = requirements.workload.trafficPattern === "bursty" ? 1.35 : 1;

  let httpRequestsPerMonth = 0;
  let httpRequestsSource: WorkloadUsageContext["httpRequestsSource"] = "none";
  const statedHttp = metric("monthlyHttpRequests");
  if (statedHttp !== undefined) {
    httpRequestsPerMonth = statedHttp;
    httpRequestsSource = "stated";
  } else if (mau !== undefined && (flags.frontend || flags.apiBackend)) {
    httpRequestsPerMonth = Math.round(mau * REQUESTS_PER_ACTIVE_USER * burstyFactor);
    httpRequestsSource = "derived";
  } else if (throughput && flags.apiBackend) {
    httpRequestsPerMonth = throughput.value * 5;
    httpRequestsSource = "derived";
  } else if (flags.frontend || flags.apiBackend) {
    httpRequestsPerMonth = 100_000;
    httpRequestsSource = "assumed";
  }

  const monthlyDataVolumeGb =
    metric("monthlyDataVolumeGb") ??
    (metric("dailyDataVolumeGb") !== undefined ? metric("dailyDataVolumeGb")! * 30 : undefined);

  const statedStorage = metric("storedDataGb");
  const retainedGb = data?.datasets.reduce((s, d) => s + d.dailyGb.mid * d.retentionDays, 0);
  const storedDataGb =
    statedStorage ??
    retainedGb ??
    (monthlyDataVolumeGb !== undefined ? monthlyDataVolumeGb : flags.objectStorage ? 50 : 5);
  const storedDataSource: ValueSource =
    statedStorage !== undefined ? "stated" : retainedGb !== undefined ? "derived" : "assumed";

  const statedDb = metric("databaseSizeGb");
  const databaseSizeGb = statedDb ?? 20;

  const statedEmails = metric("monthlyEmails");
  let monthlyEmails: number | undefined;
  let monthlyEmailsSource: WorkloadUsageContext["monthlyEmailsSource"] = "none";
  if (statedEmails !== undefined) {
    monthlyEmails = statedEmails;
    monthlyEmailsSource = "stated";
  } else if (flags.notifications || flags.authentication) {
    const fromUsers = mau !== undefined ? mau * 2 : 0;
    const fromWork = throughput ? throughput.value : 0;
    monthlyEmails = Math.max(500, fromUsers, fromWork);
    monthlyEmailsSource = "assumed";
  }

  if (listStatedNumericMetrics(requirements).length === 0 && !async) {
    unknowns.push("No explicit workload volumes in requirements model");
  }

  return {
    async,
    throughput,
    apiCallsPerMonth,
    mau,
    mauSource,
    peakConcurrent,
    peakSource,
    burstyFactor,
    httpRequestsPerMonth,
    httpRequestsSource,
    storedDataGb,
    storedDataSource,
    databaseSizeGb,
    databaseSizeSource: statedDb !== undefined ? "stated" : "assumed",
    monthlyDataVolumeGb,
    monthlyJobRuns: metric("monthlyJobRuns"),
    monthlyEmails,
    monthlyEmailsSource,
    unknowns,
    metric,
    data,
    namedUsers: namedUsers > 0 ? namedUsers : undefined,
  };
}
