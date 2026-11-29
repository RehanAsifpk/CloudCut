import { describeQuantity } from "@/lib/workload-quantities";
import { PRICING_SNAPSHOT_DATE } from "@/src/pricing/load-pricing";
import type { RequirementsModel } from "@/src/types";

import {
  humanizeWorkloadMetricKey,
  isAsyncWorkload,
  listStatedNumericMetrics,
} from "./workload-metrics";

export function buildPricingAssumptionLines(
  requirements: RequirementsModel,
): string[] {
  const lines: string[] = [
    `Unit prices are official on-demand list prices (AWS Price List API, us-east-1; Azure Retail Prices API, eastus), snapshot ${PRICING_SNAPSHOT_DATE}, with published free tiers and volume tiers applied. Reservations, savings plans, taxes and support plans are excluded.`,
    `Region preference: ${requirements.constraints.preferredRegions.join(", ") || "none stated"}; prices in other regions typically differ by 0-20%.`,
  ];

  const profile = requirements.workloadProfile;
  if (profile && profile.quantities.length > 0) {
    for (const q of profile.quantities.filter((x) => x.basis !== "derived")) {
      lines.push(`${describeQuantity(q)}.`);
    }
    const derivedCount = profile.quantities.filter((x) => x.basis === "derived").length;
    if (derivedCount > 0) {
      lines.push(
        `${derivedCount} further quantities are derived from these by unit/time conversion (formulas in the workload interpretation); derived averages are not peaks.`,
      );
    }
    return [
      ...lines,
      "Non-catalogue fees (third-party SaaS, email tools, payment gateways) are excluded from cloud totals.",
      "Per-component usage (storage tiers, compute hours, scans) is shown in the cost tab with low/expected/high scenarios; unknowns are stated rather than invented.",
    ];
  }

  const stated = listStatedNumericMetrics(requirements);
  for (const { key, value } of stated) {
    const label = humanizeWorkloadMetricKey(key);
    const provenance =
      requirements.workloadMetrics?.statedInDescription ||
      key === "monthlyActiveUsers"
        ? "stated in brief or requirements model"
        : "structured in requirements model";
    lines.push(`${label}: ${value.toLocaleString()} (${provenance}).`);
  }

  const derived = requirements.workloadInterpretation?.derivedMetrics;
  if (derived && Object.keys(derived).length > 0) {
    const sample = Object.entries(derived)
      .slice(0, 3)
      .map(([k, v]) => `${k}=${v}`)
      .join(", ");
    lines.push(`Derived rates (averages, not peaks): ${sample}.`);
  }

  if (stated.length === 0) {
    lines.push(
      "No explicit workload volumes in requirements model — usage heuristics stay conservative and mark low confidence instead of inventing volume.",
    );
  } else if (
    isAsyncWorkload(requirements) &&
    stated.every(({ key }) => key === "monthlyActiveUsers")
  ) {
    lines.push(
      "Background/async workload flagged but throughput volume not stated — queue and worker usage use conservative multipliers only.",
    );
  }

  lines.push(
    "Non-catalogue fees (third-party SaaS, email tools, payment gateways) are excluded from cloud totals.",
  );
  lines.push(
    "Per-component usage (hours, requests, messages, storage) is shown in the cost tab with confidence labels; null fields are unknown, not invented.",
  );

  return lines;
}