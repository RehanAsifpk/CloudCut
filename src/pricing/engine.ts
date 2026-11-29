import type { PricingMeter, PricingService, PricingSku } from "@/src/types";

/** Monthly usage per pricing dimension (base units, see src/pricing/meters.ts). */
export type MeterUsage = {
  dimensions: Record<string, number>;
  /** Explicit SKU name; otherwise the strategy default is used. */
  sku?: string;
};

export type EstimateConfidence = "high" | "medium" | "low";

export type MeterLine = {
  key: string;
  label: string;
  /** Quantity in priced units (e.g. 0.81 for "1M requests"). */
  quantity: number;
  unit: string;
  costUsd: number;
  rate: string;
};

export type LineItemResult = {
  monthlyExpectedUsd?: number;
  monthlyLowUsd?: number;
  monthlyHighUsd?: number;
  incomplete: boolean;
  meterLines: MeterLine[];
  sku?: PricingSku;
};

/** Low/high multipliers reflect how much of the usage was stated vs assumed. */
const RANGE_BY_CONFIDENCE: Record<EstimateConfidence, [number, number]> = {
  high: [0.9, 1.15],
  medium: [0.75, 1.4],
  low: [0.5, 2],
};

export function selectSku(
  pricing: PricingService,
  strategy: string | undefined,
  requested?: string,
): PricingSku | undefined {
  const skus = pricing.skus ?? [];
  if (skus.length === 0) {
    return undefined;
  }
  if (requested) {
    const norm = normalizeSkuName(requested);
    const hit = skus.find((s) => normalizeSkuName(s.name) === norm);
    if (hit) {
      return hit;
    }
  }
  const byStrategy = strategy ? pricing.skuByStrategy?.[strategy] : undefined;
  return (
    skus.find((s) => s.name === byStrategy) ??
    skus.find((s) => s.name === pricing.skuByStrategy?.balanced) ??
    skus[0]
  );
}

function normalizeSkuName(name: string): string {
  return name.toLowerCase().replace(/^(standard_|db\.|cache\.|kafka\.|ml\.)/, "").replace(/[\s_-]/g, "");
}

/** Cost of `quantity` priced units across graduated tiers after the free allowance. */
export function tieredCost(meter: PricingMeter, quantity: number): number {
  const tiers = meter.tiers ?? [];
  const billable = Math.max(0, quantity - (meter.freeUnits ?? 0));
  if (tiers.length === 0 || billable <= 0) {
    return 0;
  }
  let cost = 0;
  for (let i = 0; i < tiers.length; i += 1) {
    const from = tiers[i]!.fromUnits;
    const to = tiers[i + 1]?.fromUnits ?? Number.POSITIVE_INFINITY;
    const inTier = Math.max(0, Math.min(billable, to) - from);
    cost += inTier * tiers[i]!.unitPriceUsd;
    if (billable <= to) {
      break;
    }
  }
  return cost;
}

function describeRate(meter: PricingMeter, sku?: PricingSku): string {
  if (meter.skuPriced) {
    return sku ? `$${sku.hourlyUsd}/hour (${sku.name})` : "SKU rate missing";
  }
  const tiers = meter.tiers ?? [];
  const paid = tiers.find((t) => t.unitPriceUsd > 0);
  const freeTier = tiers[0]?.unitPriceUsd === 0 ? tiers[1]?.fromUnits : undefined;
  const free = (meter.freeUnits ?? 0) + (freeTier ?? 0);
  const base = paid ? `$${paid.unitPriceUsd} per ${meter.unit}` : "free";
  const extraTiers = tiers.filter((t) => t.unitPriceUsd > 0).length > 1 ? ", volume tiers apply" : "";
  return free > 0
    ? `${base} after ${formatQty(free * meter.unitQuantity)} free${extraTiers}`
    : `${base}${extraTiers}`;
}

export function calculateMonthlyCost(
  pricing: PricingService,
  usage: MeterUsage,
  confidence: EstimateConfidence = "medium",
  strategy?: string,
): LineItemResult {
  const sku = selectSku(pricing, strategy, usage.sku);
  const meterLines: MeterLine[] = [];
  let expected = 0;

  for (const meter of pricing.meters) {
    const base = usage.dimensions[meter.dimension] ?? 0;
    const quantity = base / meter.unitQuantity;
    let cost: number;
    if (meter.skuPriced) {
      if (!sku) {
        return { incomplete: true, meterLines };
      }
      cost = quantity * sku.hourlyUsd;
    } else {
      cost = tieredCost(meter, quantity);
    }
    expected += cost;
    meterLines.push({
      key: meter.key,
      label: meter.label,
      quantity,
      unit: meter.unit,
      costUsd: roundUsd(cost),
      rate: describeRate(meter, sku),
    });
  }

  const [lowF, highF] = RANGE_BY_CONFIDENCE[confidence];
  return {
    monthlyExpectedUsd: roundUsd(expected),
    monthlyLowUsd: roundUsd(expected * lowF),
    monthlyHighUsd: roundUsd(expected * highF),
    incomplete: false,
    meterLines,
    sku,
  };
}

/** Human-readable breakdown, e.g. "0.81M requests × $0.20 per 1M requests after 1 free = $0.00". */
export function describeMeterLines(result: LineItemResult): string {
  const parts = result.meterLines
    .filter((l) => l.quantity > 0)
    .map((l) => `${l.label}: ${formatQty(l.quantity)} × ${l.unit} @ ${l.rate} = $${l.costUsd.toFixed(2)}`);
  return parts.length > 0 ? parts.join("; ") : "No billable usage under the stated workload";
}

export function formatQty(n: number): string {
  if (n === 0) return "0";
  if (Math.abs(n) >= 100) return Math.round(n).toLocaleString("en-US");
  if (Math.abs(n) >= 1) return Number(n.toFixed(2)).toString();
  return Number(n.toPrecision(3)).toString();
}

function roundUsd(value: number): number {
  return Math.round(value * 100) / 100;
}

export function sumTotals(
  lines: Array<Pick<LineItemResult, "monthlyExpectedUsd" | "monthlyLowUsd" | "monthlyHighUsd" | "incomplete">>,
): {
  totalMonthlyExpectedUsd?: number;
  totalMonthlyLowUsd?: number;
  totalMonthlyHighUsd?: number;
  incomplete: boolean;
} {
  let incomplete = false;
  let expected = 0;
  let low = 0;
  let high = 0;
  let hasExpected = false;

  for (const line of lines) {
    if (line.incomplete || line.monthlyExpectedUsd === undefined) {
      incomplete = true;
      continue;
    }
    hasExpected = true;
    expected += line.monthlyExpectedUsd;
    low += line.monthlyLowUsd ?? line.monthlyExpectedUsd;
    high += line.monthlyHighUsd ?? line.monthlyExpectedUsd;
  }

  if (!hasExpected) {
    return { incomplete: true };
  }

  return {
    totalMonthlyExpectedUsd: roundUsd(expected),
    totalMonthlyLowUsd: roundUsd(low),
    totalMonthlyHighUsd: roundUsd(high),
    incomplete,
  };
}
