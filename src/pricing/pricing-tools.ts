import type {
  ArchitectureVariant,
  CostEstimate,
  Provider,
  RequirementsModel,
} from "@/src/types";

import { estimateVariantCost } from "./estimate-for-variant";
import { calculateMonthlyCost } from "./engine";
import { getServiceById } from "@/src/providers/load-catalogue";

import { findPricing, getPricingForProvider } from "./load-pricing";
import { pickRegionForProvider } from "./region";
import { deriveComponentUsage } from "./usage-heuristics";

export const PRICING_TOOL_NAMES = [
  "list_catalogue_services",
  "get_pricing_rates",
  "price_component",
  "price_variant",
  "compare_to_budget",
] as const;

export type PricingToolName = (typeof PRICING_TOOL_NAMES)[number];

export type PricingToolContext = {
  variants: ArchitectureVariant[];
  requirements: RequirementsModel;
  pricedByVariantId: Map<string, CostEstimate>;
};

function regionFor(
  provider: Provider,
  requirements: RequirementsModel,
): string {
  return pickRegionForProvider(provider, requirements.constraints.preferredRegions);
}

export function executePricingTool(
  name: string,
  args: Record<string, unknown>,
  ctx: PricingToolContext,
): unknown {
  switch (name) {
    case "list_catalogue_services": {
      const provider = args.provider as Provider;
      const search = typeof args.search === "string" ? args.search.toLowerCase() : "";
      let list = getPricingForProvider(provider).map((p) => ({
        serviceId: p.id,
        displayName: getServiceById(provider, p.id)?.displayName ?? p.id,
        usageKind: p.usageKind,
        meters: p.meters.map((m) => m.label),
        region: p.region,
        sourceLabel: p.sourceLabel,
      }));
      if (search) {
        list = list.filter(
          (p) =>
            p.serviceId.toLowerCase().includes(search) ||
            p.displayName.toLowerCase().includes(search),
        );
      }
      return { count: list.length, services: list.slice(0, 40) };
    }

    case "get_pricing_rates": {
      const provider = args.provider as Provider;
      const serviceId = String(args.serviceId);
      const region =
        typeof args.region === "string"
          ? args.region
          : regionFor(provider, ctx.requirements);
      const pricing = findPricing(provider, serviceId, region);
      if (!pricing) {
        return { found: false, serviceId, region };
      }
      return {
        found: true,
        pricing: {
          serviceId: pricing.id,
          displayName: getServiceById(provider, pricing.id)?.displayName ?? pricing.id,
          region: pricing.region,
          meters: pricing.meters.map((m) => ({
            label: m.label,
            unit: m.unit,
            tiers: m.tiers,
            freeUnits: m.freeUnits,
            skuPriced: m.skuPriced,
          })),
          skus: pricing.skus,
          skuByStrategy: pricing.skuByStrategy,
          caveats: pricing.caveats,
          snapshotDate: pricing.snapshotDate,
          sourceLabel: pricing.sourceLabel,
        },
      };
    }

    case "price_component": {
      const variantId = String(args.variantId);
      const componentId = String(args.componentId);
      const variant = ctx.variants.find((v) => v.id === variantId);
      if (!variant) {
        return { error: `Unknown variant: ${variantId}` };
      }
      const component = variant.components.find((c) => c.id === componentId);
      if (!component) {
        return { error: `Unknown component: ${componentId}` };
      }
      const region = regionFor(variant.provider, ctx.requirements);
      const pricing = findPricing(variant.provider, component.serviceId, region);
      if (!pricing) {
        return {
          error: `No catalogue price for ${component.serviceId}`,
          componentId,
        };
      }
      const derived = deriveComponentUsage(variant, component, ctx.requirements);
      const line = calculateMonthlyCost(pricing, derived.usage, derived.confidence, variant.strategy);
      return {
        variantId,
        componentId,
        serviceName: component.serviceName,
        region,
        sku: line.sku?.name,
        meterLines: line.meterLines,
        assumptions: derived.usageAssumptions,
        confidence: derived.confidence,
        monthlyExpectedUsd: line.monthlyExpectedUsd,
        monthlyLowUsd: line.monthlyLowUsd,
        monthlyHighUsd: line.monthlyHighUsd,
        pricingSourceLabel: pricing.sourceLabel,
      };
    }

    case "price_variant": {
      const variantId = String(args.variantId);
      const variant = ctx.variants.find((v) => v.id === variantId);
      if (!variant) {
        return { error: `Unknown variant: ${variantId}` };
      }
      const estimate = estimateVariantCost(variant, ctx.requirements);
      ctx.pricedByVariantId.set(variantId, estimate);
      return {
        variantId,
        estimateQuality: estimate.estimateQuality,
        totalMonthlyExpectedUsd: estimate.totalMonthlyExpectedUsd,
        totalMonthlyLowUsd: estimate.totalMonthlyLowUsd,
        totalMonthlyHighUsd: estimate.totalMonthlyHighUsd,
        componentCount: estimate.components.length,
        warnings: estimate.warnings,
        region: estimate.region,
      };
    }

    case "compare_to_budget": {
      const variantId = String(args.variantId);
      const budget =
        typeof args.monthlyBudgetUsd === "number"
          ? args.monthlyBudgetUsd
          : ctx.requirements.constraints.monthlyBudgetUsd;
      const estimate =
        ctx.pricedByVariantId.get(variantId) ??
        (() => {
          const variant = ctx.variants.find((v) => v.id === variantId);
          if (!variant) {
            return undefined;
          }
          const e = estimateVariantCost(variant, ctx.requirements);
          ctx.pricedByVariantId.set(variantId, e);
          return e;
        })();
      if (!estimate) {
        return { error: `Unknown variant: ${variantId}` };
      }
      const expected = estimate.totalMonthlyExpectedUsd;
      if (budget === undefined || expected === undefined) {
        return {
          variantId,
          budgetUsd: budget,
          monthlyExpectedUsd: expected,
          withinBudget: null,
          message: "Budget or estimate missing — cannot compare.",
        };
      }
      const within = expected <= budget;
      return {
        variantId,
        budgetUsd: budget,
        monthlyExpectedUsd: expected,
        monthlyLowUsd: estimate.totalMonthlyLowUsd,
        monthlyHighUsd: estimate.totalMonthlyHighUsd,
        withinBudget: within,
        overByUsd: within ? 0 : Math.round((expected - budget) * 100) / 100,
        message: within
          ? `Expected $${expected}/mo is within budget $${budget}/mo.`
          : `Expected $${expected}/mo exceeds budget $${budget}/mo.`,
      };
    }

    default:
      return { error: `Unknown tool: ${name}` };
  }
}

export const PRICING_OPENAI_TOOLS = [
  {
    type: "function" as const,
    function: {
      name: "list_catalogue_services",
      description:
        "List priced services for AWS or Azure (official on-demand list prices snapshotted from the AWS Price List API / Azure Retail Prices API).",
      parameters: {
        type: "object",
        properties: {
          provider: { type: "string", enum: ["aws", "azure"] },
          search: {
            type: "string",
            description: "Optional filter on service id or display name",
          },
        },
        required: ["provider"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "get_pricing_rates",
      description:
        "Get the billing meters (tiers, free allowances) and instance SKUs for one service id.",
      parameters: {
        type: "object",
        properties: {
          provider: { type: "string", enum: ["aws", "azure"] },
          serviceId: { type: "string" },
          region: { type: "string" },
        },
        required: ["provider", "serviceId"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "price_component",
      description:
        "Compute one component's monthly cost with per-meter breakdown, chosen SKU and the workload assumptions behind it.",
      parameters: {
        type: "object",
        properties: {
          variantId: { type: "string" },
          componentId: { type: "string" },
        },
        required: ["variantId", "componentId"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "price_variant",
      description:
        "Compute full indicative monthly cost breakdown for an architecture variant. You MUST call this for every variant id. Dollar totals come only from this tool.",
      parameters: {
        type: "object",
        properties: {
          variantId: { type: "string" },
        },
        required: ["variantId"],
      },
    },
  },
  {
    type: "function" as const,
    function: {
      name: "compare_to_budget",
      description:
        "Compare a priced variant expected monthly cost against the project budget.",
      parameters: {
        type: "object",
        properties: {
          variantId: { type: "string" },
          monthlyBudgetUsd: { type: "number" },
        },
        required: ["variantId"],
      },
    },
  },
];