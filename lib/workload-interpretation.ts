import type { RequirementsModel } from "@/src/types";

import { derivedRates, isAsyncWorkload, listStatedNumericMetrics } from "./workload-metrics";
import { describeQuantity } from "./workload-quantities";

export type WorkloadInterpretation = {
  explicitMetrics: Record<string, number | undefined>;
  derivedMetrics: Record<string, number | undefined>;
  assumptions: string[];
  unknowns: string[];
  notes: string[];
  quantities?: string[];
  corrections?: string[];
};

export function buildWorkloadInterpretation(
  requirements: RequirementsModel,
  corrections: string[] = [],
): WorkloadInterpretation {
  const explicitMetrics: Record<string, number | undefined> = {};
  const derivedMetrics: Record<string, number | undefined> = {};
  const assumptions = [...requirements.assumptions];
  const unknowns = [...requirements.unknowns];
  const notes: string[] = [];
  const profile = requirements.workloadProfile;

  for (const { key, value } of listStatedNumericMetrics(requirements)) {
    explicitMetrics[key] = value;
    Object.assign(derivedMetrics, derivedRates(key, value));
  }

  for (const q of profile?.quantities ?? []) {
    if (q.value === undefined || q.unit === "flag" || q.unit === "signals") continue;
    if (q.basis === "stated") {
      explicitMetrics[q.key] = q.value;
      if (q.min !== undefined) explicitMetrics[`${q.key}Min`] = q.min;
    } else if (q.basis === "derived") {
      derivedMetrics[q.key] = Math.round(q.value * 100) / 100;
    } else if (q.basis === "assumed") {
      const line = `Assumed — ${describeQuantity(q)}`;
      if (!assumptions.includes(line)) assumptions.push(line);
    }
  }
  for (const u of profile?.unknowns ?? []) {
    if (!unknowns.some((x) => x.toLowerCase() === u.toLowerCase())) unknowns.push(u);
  }
  notes.push(...(profile?.notes ?? []));

  if (Object.keys(derivedMetrics).length > 0) {
    notes.push("Derived values keep their unit and time basis (30-day month, 365-day year); averages are not peak-load guarantees.");
  }

  const hasIntegrations = (requirements.integrations?.length ?? 0) > 0;
  if (isAsyncWorkload(requirements) && !profile?.quantities.some((q) => q.key === "dataIngestDaily")) {
    if (
      requirements.workloadMetrics?.estimatedApiCallsPerMonth === undefined &&
      !unknowns.some((u) => /api call|rate limit|third.?party/i.test(u))
    ) {
      unknowns.push("External API calls or operations per work item (not stated)");
    }
    if (
      !explicitMetrics.monthlyJobRuns &&
      !explicitMetrics.monthlyWorkUnits &&
      !unknowns.some((u) => /peak batch|concurrency|processing time/i.test(u))
    ) {
      unknowns.push("Peak batch size and average processing duration per work item");
    }
    if (hasIntegrations && !unknowns.some((u) => /rate limit/i.test(u))) {
      unknowns.push("Third-party provider rate limits (not stated)");
    }
  }

  return {
    explicitMetrics,
    derivedMetrics,
    assumptions,
    unknowns,
    notes,
    quantities: profile?.quantities.filter((q) => q.unit !== "flag" && q.unit !== "signals").map(describeQuantity),
    corrections: corrections.length > 0 ? corrections : undefined,
  };
}
