import type { RequirementsModel } from "@/src/types";

import { extractWorkloadProfile, profileQuantity, profileValue, type WorkloadProfile } from "./workload-quantities";

type NumberKind = "data" | "money" | "duration" | "percent" | "count";
type TextNumber = { value: number; kind: NumberKind; gb?: number };

const NUMBER_RE = /(\$\s?)?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(k|thousand|m|million|bn|billion)?\b\s*(pb|tb|gb|mb|kb|%|usd|dollars?|hours?|hrs?|minutes?|mins?|seconds?|secs?|ms|days?|weeks?|months?|years?)?/gi;

/** Every number in the text, classified by the unit that follows it. */
export function statedNumbers(text: string): TextNumber[] {
  const out: TextNumber[] = [];
  for (const m of text.matchAll(NUMBER_RE)) {
    const scale = m[3]?.toLowerCase();
    const factor = scale === "k" || scale === "thousand" ? 1e3 : scale === "m" || scale === "million" ? 1e6 : scale ? 1e9 : 1;
    const value = Number(m[2]!.replace(/,/g, "")) * factor;
    const unit = m[4]?.toLowerCase() ?? "";
    if (m[1] || /^(usd|dollars?)$/.test(unit)) out.push({ value, kind: "money" });
    else if (/^(pb|tb|gb|mb|kb)$/.test(unit)) {
      const gb = unit === "pb" ? value * 1e6 : unit === "tb" ? value * 1e3 : unit === "mb" ? value / 1e3 : unit === "kb" ? value / 1e6 : value;
      out.push({ value, kind: "data", gb });
    } else if (unit === "%") out.push({ value, kind: "percent" });
    else if (unit) out.push({ value, kind: "duration" });
    else out.push({ value, kind: "count" });
  }
  return out;
}

/** Time conversions a metric may legitimately apply to a stated number (day↔month↔year, hour→month). */
const TIME_FACTORS = [1, 24, 30, 30.42, 365 / 12, 4.33, 7, 12, 52, 365, 720, 730, 1 / 30, 1 / 12, 1 / 24];

function near(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(0.5, Math.abs(b) * 0.03);
}

function supportedBy(value: number, candidates: number[]): boolean {
  return candidates.some((c) => TIME_FACTORS.some((f) => near(value, c * f)));
}

function metricKind(key: string): "data" | "duration" | "count" {
  if (/(Gb|Mb|Tb)$/.test(key)) return "data";
  if (/(Seconds|Minutes|Hours|Ms|Days)$|PerUnit$/.test(key)) return "duration";
  return "count";
}

function toKeyUnitGb(key: string, value: number): number {
  return /Tb$/.test(key) ? value * 1e3 : /Mb$/.test(key) ? value / 1e3 : value;
}

export type ReconcileResult = {
  requirements: RequirementsModel;
  profile: WorkloadProfile;
  corrections: string[];
};

/**
 * Replace LLM workload numbers with deterministic, unit-preserving values from the brief.
 * A metric survives only if a stated number (or a time conversion of one, with a compatible unit) supports it.
 */
export function reconcileRequirementsWithBrief(
  requirements: RequirementsModel,
  briefText: string,
  options: { protectedPeakConcurrentUsers?: number } = {},
): ReconcileResult {
  const profile = extractWorkloadProfile(briefText);
  const numbers = statedNumbers(briefText);
  const counts = numbers.filter((n) => n.kind === "count").map((n) => n.value);
  const dataGb = numbers.filter((n) => n.kind === "data").map((n) => n.gb!);
  const durations = numbers.filter((n) => n.kind === "duration").map((n) => n.value);
  const corrections: string[] = [];

  const overrides: Array<[string, number | undefined, string]> = [
    ["dailyDataVolumeGb", profileValue(profile, "dataIngestDaily"), "stated daily volume, unit GB/day"],
    ["monthlyDataVolumeGb", profileValue(profile, "dataIngestMonthly"), "daily volume × 30 days"],
    ["monthlyJobRuns", profileValue(profile, "monthlyRuns"), "stated run frequency × 30 days"],
    ["avgFileSizeMb", profileValue(profile, "avgFileSizeMb"), "stated file size"],
    ["databaseSizeGb", profileValue(profile, "databaseSizeGb"), "stated database size"],
  ];
  const overridden = new Set(overrides.filter(([, v]) => v !== undefined).map(([k]) => k));

  const metrics: Record<string, number | boolean> = { ...(requirements.workloadMetrics ?? {}) } as Record<string, number | boolean>;
  for (const [key, raw] of Object.entries(metrics)) {
    if (typeof raw !== "number" || raw <= 0 || overridden.has(key)) continue;
    const kind = metricKind(key);
    const ok =
      kind === "data"
        ? supportedBy(toKeyUnitGb(key, raw), dataGb)
        : kind === "duration"
          ? supportedBy(raw, durations) || supportedBy(raw / 60, durations) || supportedBy(raw / 3600, durations)
          : supportedBy(raw, counts);
    if (!ok) {
      delete metrics[key];
      corrections.push(`Removed ${key}=${raw}: no stated quantity in the brief supports it (${kind === "count" ? "counts cannot be derived from data sizes" : `unit: ${kind}`}).`);
    }
  }

  const setMetric = (key: string, value: number | undefined, why: string) => {
    if (value === undefined) return;
    const prev = metrics[key];
    if (typeof prev === "number" && near(prev, value)) {
      metrics[key] = value;
      return;
    }
    metrics[key] = value;
    corrections.push(prev === undefined ? `Set ${key}=${round(value)} (${why}).` : `Corrected ${key} from ${prev} to ${round(value)} (${why}).`);
  };
  for (const [key, value, why] of overrides) setMetric(key, value, why);
  const perMonthCounts = profile.quantities.filter((q) => q.per === "month" && q.unit !== "GB" && q.unit !== "runs" && q.unit !== "USD" && q.unit !== "users" && /Per(Month)$/.test(q.key));
  if (perMonthCounts.length > 0 && metrics.monthlyWorkUnits === undefined) {
    setMetric("monthlyWorkUnits", perMonthCounts[0]!.value, `${perMonthCounts[0]!.unit} per month`);
  }
  if (profileValue(profile, "dataIngestDaily") !== undefined && typeof metrics.monthlyWorkUnits === "number") {
    const supported = perMonthCounts.some((q) => near(metrics.monthlyWorkUnits as number, q.value ?? -1));
    if (!supported) {
      corrections.push(`Removed monthlyWorkUnits=${metrics.monthlyWorkUnits}: data volume is tracked in GB, not invented work units.`);
      delete metrics.monthlyWorkUnits;
    }
  }

  const users = { ...requirements.expectedUsers };
  const checkUser = (field: keyof typeof users, profileKey: string) => {
    const stated = profileValue(profile, profileKey);
    const current = users[field];
    if (stated !== undefined) {
      if (current !== undefined && !near(current, stated)) corrections.push(`Corrected ${field} from ${current} to ${stated} (stated in brief).`);
      users[field] = stated;
      return;
    }
    if (current !== undefined && !counts.some((c) => near(current, c))) {
      corrections.push(`Removed ${field}=${current}: not stated in the brief (named analysts/dashboard users are not monthly active users).`);
      delete users[field];
    }
  };
  checkUser("monthlyActiveUsers", "monthlyActiveUsers");
  checkUser("dailyActiveUsers", "dailyActiveUsers");
  if (options.protectedPeakConcurrentUsers !== undefined) {
    users.peakConcurrentUsers = options.protectedPeakConcurrentUsers;
  } else {
    const query = profileQuantity(profile, "peakConcurrentQueryUsers");
    const peak = profileQuantity(profile, "peakConcurrentUsers");
    const statedPeak = peak?.max ?? peak?.value ?? query?.max ?? query?.value;
    if (statedPeak !== undefined) {
      if (users.peakConcurrentUsers !== undefined && !near(users.peakConcurrentUsers, statedPeak)) {
        corrections.push(`Corrected peakConcurrentUsers from ${users.peakConcurrentUsers} to ${statedPeak} (stated peak${query && !peak ? " query concurrency" : ""}).`);
      }
      users.peakConcurrentUsers = statedPeak;
    } else if (users.peakConcurrentUsers !== undefined && !counts.some((c) => near(users.peakConcurrentUsers!, c))) {
      corrections.push(`Removed peakConcurrentUsers=${users.peakConcurrentUsers}: no stated concurrency.`);
      delete users.peakConcurrentUsers;
    }
  }

  const flags = { ...requirements.requirements };
  if (profileValue(profile, "dataIngestDaily") !== undefined && profileValue(profile, "runsPerDay") !== undefined) {
    flags.batchDataProcessing = true;
    flags.objectStorage = true;
  }
  if (profileValue(profile, "namedAnalyticsUsers") !== undefined) flags.analytics = true;

  const budget = profileValue(profile, "monthlyBudgetUsd");
  const clarificationQuestions = requirements.clarificationQuestions.filter((q) => {
    const answered = isAnsweredByProfile(q, profile);
    if (answered) corrections.push(`Dropped clarification question already answered in the brief: "${q}"`);
    return !answered;
  });
  const unknowns = requirements.unknowns.filter((u) => !isAnsweredByProfile(u, profile));
  return {
    profile,
    corrections,
    requirements: {
      ...requirements,
      clarificationQuestions,
      unknowns,
      requirements: flags,
      expectedUsers: users,
      workloadMetrics: metrics as RequirementsModel["workloadMetrics"],
      constraints: {
        ...requirements.constraints,
        monthlyBudgetUsd: requirements.constraints.monthlyBudgetUsd ?? budget,
      },
      workloadProfile: profile,
    },
  };
}

const ANSWERED_TOPICS: Array<[RegExp, string[]]> = [
  [/\b(data volume|how much data|gb|tb|ingest(?:ion)? (?:volume|rate)|volume of data)\b/i, ["dataIngestDaily"]],
  [/\b(retain|retention|how long .* (?:keep|store))\b/i, ["rawRetentionDays", "dataRetentionDays"]],
  [/\bbudget\b/i, ["monthlyBudgetUsd"]],
  [/\b(processing window|sla|complete within|deadline|how quickly .* (?:process|complete))\b/i, ["processingWindowHours"]],
  [/\b(how often|frequency|schedule)\b.*\b(pipeline|job|batch|run|process)/i, ["runsPerDay"]],
  [/\b(concurrent|simultaneous|at the same time)\b/i, ["peakConcurrentQueryUsers", "peakConcurrentUsers"]],
  [/\b(how many (?:analysts|users|people)|number of (?:analysts|users)|user count|active users)\b/i, ["analysts", "monthlyActiveUsers", "dailyActiveUsers", "registeredUsers"]],
];

/** True when the brief already states the quantity a question/unknown asks about. */
export function isAnsweredByProfile(text: string, profile: WorkloadProfile | undefined): boolean {
  if (!profile) return false;
  return ANSWERED_TOPICS.some(([re, keys]) => re.test(text) && keys.some((k) => profileValue(profile, k) !== undefined && profileQuantity(profile, k)?.basis !== "assumed"));
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
