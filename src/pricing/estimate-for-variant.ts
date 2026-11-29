import type {
  ArchitectureVariant,
  CostEstimate,
  RequirementsModel,
} from "@/src/types";

import { calculateMonthlyCost, describeMeterLines, sumTotals, type LineItemResult } from "./engine";
import { findPricing } from "./load-pricing";
import { pickRegionForProvider } from "./region";
import { deriveComponentUsage, type ComponentUsageDerivation } from "./usage-heuristics";

const STANDARD_EXCLUSIONS = [
  "Taxes and regulatory fees",
  "Premium support plans",
  "Domain registration and third-party SaaS",
  "Payment processor fees (Stripe/PayPal)",
  "Internet egress outside the CDN and cross-region data transfer",
  "Reserved/savings-plan discounts (on-demand list prices used)",
  "Production log volume spikes",
];

const REFERENCE_REGION = { aws: "us-east-1", azure: "eastus" } as const;

function defaultRegion(
  provider: ArchitectureVariant["provider"],
  requirements: RequirementsModel,
): string {
  return pickRegionForProvider(
    provider,
    requirements.constraints.preferredRegions,
  );
}

export function estimateVariantCost(
  variant: ArchitectureVariant,
  requirements: RequirementsModel,
): CostEstimate {
  const region = defaultRegion(variant.provider, requirements);
  const lines: CostEstimate["components"] = [];
  const calcLines: LineItemResult[] = [];
  const warnings: string[] = [];
  let snapshotDate = "unknown";

  let lowConfidenceLines = 0;

  for (const component of variant.components) {
    const pricing = findPricing(variant.provider, component.serviceId);
    const derived = deriveComponentUsage(variant, component, requirements);

    if (!pricing) {
      warnings.push(`No official price entry for ${component.serviceId}`);
      lines.push({
        componentId: component.id,
        serviceName: component.serviceName,
        usageAssumptions: serializeAssumptions(derived),
        formulaDescription: "No matching price catalogue entry",
        pricingSourceLabel: "missing",
        estimateConfidence: "low",
        warnings: derived.warnings,
      });
      calcLines.push({ incomplete: true, meterLines: [] });
      lowConfidenceLines += 1;
      continue;
    }

    snapshotDate = pricing.snapshotDate;
    const cost = calculateMonthlyCost(pricing, derived.usage, derived.confidence, variant.strategy);
    if (derived.usageLow && derived.usageHigh && cost.monthlyExpectedUsd !== undefined) {
      const low = calculateMonthlyCost(pricing, derived.usageLow, derived.confidence, variant.strategy).monthlyExpectedUsd;
      const high = calculateMonthlyCost(pricing, derived.usageHigh, derived.confidence, variant.strategy).monthlyExpectedUsd;
      if (low !== undefined && high !== undefined) {
        cost.monthlyLowUsd = Math.min(low, cost.monthlyExpectedUsd);
        cost.monthlyHighUsd = Math.max(high, cost.monthlyExpectedUsd);
      }
    }
    calcLines.push(cost);
    if (derived.confidence === "low") {
      lowConfidenceLines += 1;
    }
    const assumptions = serializeAssumptions(derived);
    if (cost.sku) {
      assumptions.sku = cost.sku.name;
      assumptions.skuHourlyUsd = cost.sku.hourlyUsd;
    }
    lines.push({
      componentId: component.id,
      serviceName: component.serviceName,
      usageAssumptions: assumptions,
      formulaDescription: `${describeMeterLines(cost)} (basis: ${derived.workloadBasis})`,
      monthlyLowUsd: cost.monthlyLowUsd,
      monthlyExpectedUsd: cost.monthlyExpectedUsd,
      monthlyHighUsd: cost.monthlyHighUsd,
      pricingSourceLabel: `${pricing.sourceLabel}, snapshot ${pricing.snapshotDate}`,
      estimateConfidence: derived.confidence,
      warnings: derived.warnings.length > 0 ? derived.warnings : undefined,
    });
  }

  const totals = sumTotals(calcLines);

  const estimateQuality = totals.incomplete
    ? "incomplete"
    : lowConfidenceLines > 0 &&
        lowConfidenceLines >= Math.ceil(lines.length / 2)
      ? "illustrative"
      : "indicative";

  if (lowConfidenceLines > 0) {
    warnings.push(
      `${lowConfidenceLines} component line(s) use low-confidence workload assumptions — validate before budgeting.`,
    );
  }
  if (region !== REFERENCE_REGION[variant.provider]) {
    warnings.push(
      `Prices are ${REFERENCE_REGION[variant.provider]} list prices; ${region} typically differs by 0-20%.`,
    );
  }

  return {
    variantId: variant.id,
    currency: "USD",
    region,
    pricingSnapshotDate: snapshotDate,
    estimateQuality,
    components: lines,
    totalMonthlyLowUsd: totals.totalMonthlyLowUsd,
    totalMonthlyExpectedUsd: totals.totalMonthlyExpectedUsd,
    totalMonthlyHighUsd: totals.totalMonthlyHighUsd,
    exclusions: STANDARD_EXCLUSIONS,
    warnings: [...warnings, ...variant.missingServicesOrPrices.map((m) => `Unresolved: ${m}`)],
  };
}

function serializeAssumptions(
  derived: ComponentUsageDerivation,
): Record<string, number | string | null> {
  return {
    ...derived.usageAssumptions,
    calculationBasis: derived.workloadBasis,
  };
}
