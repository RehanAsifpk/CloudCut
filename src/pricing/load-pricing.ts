import awsPricing from "@/src/data/pricing/aws.json";
import azurePricing from "@/src/data/pricing/azure.json";
import { pricingServiceSchema } from "@/src/schemas";

import type { PricingService, Provider } from "@/src/types";

function parseCatalogue(raw: unknown): PricingService[] {
  const services =
    raw && typeof raw === "object" && Array.isArray((raw as { services?: unknown }).services)
      ? (raw as { services: unknown[] }).services
      : [];
  return services
    .map((item) => pricingServiceSchema.safeParse(item))
    .filter((r) => r.success)
    .map((r) => r.data);
}

const AWS_PRICING = parseCatalogue(awsPricing);
const AZURE_PRICING = parseCatalogue(azurePricing);

export const HOURS_PER_MONTH = 730;

export const PRICING_SNAPSHOT_DATE = String((awsPricing as { snapshotDate?: string }).snapshotDate ?? "unknown");

export function getPricingForProvider(provider: Provider): PricingService[] {
  return provider === "aws" ? AWS_PRICING : AZURE_PRICING;
}

/**
 * Prices are snapshotted for one reference region per provider (us-east-1 / eastus);
 * other regions reuse them and the estimate warns about regional differences.
 */
export function findPricing(
  provider: Provider,
  serviceId: string,
  _preferredRegion?: string,
): PricingService | undefined {
  return getPricingForProvider(provider).find((p) => p.id === serviceId);
}
