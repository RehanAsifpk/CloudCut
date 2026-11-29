import awsServices from "@/src/data/services/aws.json";
import azureServices from "@/src/data/services/azure.json";
import { calculateMonthlyCost } from "@/src/pricing/engine";
import { findPricing, HOURS_PER_MONTH } from "@/src/pricing/load-pricing";

import type { Provider } from "@/src/types";

import type { CloudServiceCatalogueEntry } from "./types";

const AWS = awsServices as CloudServiceCatalogueEntry[];
const AZURE = azureServices as CloudServiceCatalogueEntry[];

export function getCatalogueForProvider(
  provider: Provider,
): CloudServiceCatalogueEntry[] {
  return provider === "aws" ? AWS : AZURE;
}

export function getServiceById(
  provider: Provider,
  serviceId: string,
): CloudServiceCatalogueEntry | undefined {
  return getCatalogueForProvider(provider).find((s) => s.id === serviceId);
}

const floorCache = new Map<string, number>();

/** Monthly cost of the service sitting idle at its smallest SKU (base fees, hourly resources, one instance). */
export function idleMonthlyFloorUsd(provider: Provider, serviceId: string): number | undefined {
  const key = `${provider}:${serviceId}`;
  if (floorCache.has(key)) {
    return floorCache.get(key);
  }
  const pricing = findPricing(provider, serviceId);
  if (!pricing) {
    return undefined;
  }
  const svc = getServiceById(provider, serviceId);
  const alwaysOn = svc?.costModel === "always-on" || svc?.costModel === "always-on-or-scaled";
  const result = calculateMonthlyCost(
    pricing,
    {
      dimensions: {
        monthlyUnits: 1,
        resourceHours: HOURS_PER_MONTH,
        instanceHours: alwaysOn ? HOURS_PER_MONTH : 0,
        vcpuHours: svc?.costModel === "always-on-or-scaled" ? HOURS_PER_MONTH * 0.25 : 0,
        memoryGbHours: svc?.costModel === "always-on-or-scaled" ? HOURS_PER_MONTH * 0.5 : 0,
      },
    },
    "high",
    "cost-conscious",
  );
  const floor = result.monthlyExpectedUsd ?? 0;
  floorCache.set(key, floor);
  return floor;
}

/** Catalogue facts for the services a variant uses, so reviewers can check limits and misfits. */
export function variantServiceFacts(variant: { provider: Provider; components: Array<{ serviceId: string }> }): string {
  const ids = [...new Set(variant.components.map((c) => c.serviceId))];
  return JSON.stringify(
    ids
      .map((id) => getServiceById(variant.provider, id))
      .filter((s): s is CloudServiceCatalogueEntry => Boolean(s))
      .map((s) => ({
        id: s.id,
        capabilities: s.capabilities,
        avoidWhen: s.avoidWhen,
        limits: s.limits,
        costModel: s.costModel,
      })),
  );
}

/** Compact, decision-oriented catalogue for designer prompts. */
export function catalogueSummaryForPrompt(provider: Provider): string {
  return JSON.stringify(
    getCatalogueForProvider(provider).map((s) => ({
      id: s.id,
      name: s.displayName,
      category: s.category,
      does: s.description,
      capabilities: s.capabilities,
      bestFor: s.bestFor,
      avoidWhen: s.avoidWhen,
      costModel: s.costModel,
      idleFloorUsdPerMonth: idleMonthlyFloorUsd(provider, s.id),
      opsEffort: s.opsEffort,
      limits: s.limits.slice(0, 3),
      skus: findPricing(provider, s.id)?.skus?.map((k) => k.name),
    })),
  );
}
