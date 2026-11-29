import { parseCostEstimatorMaxSteps } from "@/lib/cost-estimator-limits";
import { AGENT_BUILDINGS, AGENT_NAMES } from "@/src/orchestration/agents-metadata";
import { runAgentTools } from "@/src/lib/llm/run-agent-tools";
import {
  executePricingTool,
  PRICING_OPENAI_TOOLS,
  type PricingToolContext,
} from "@/src/pricing/pricing-tools";
import { estimateVariantCost } from "@/src/pricing/estimate-for-variant";
import type {
  ArchitectureVariant,
  CostEstimate,
  RequirementsModel,
} from "@/src/types";

export type CostEstimatorToolObserver = (info: {
  toolName: string;
  arguments: Record<string, unknown>;
  resultSummary: string;
}) => void;

const SYSTEM = `You are the CloudCut Cost Estimator agent in a multi-agent architecture review.

RULES:
- NEVER invent dollar amounts. All prices MUST come from pricing tools (official AWS/Azure on-demand list prices with free tiers applied).
- For EACH architecture variant id you receive, you MUST call price_variant at least once.
- Call price_component for the 1-2 most expensive components so you can name the cost driver (always-on SKU, per-request meter, base fee).
- Use compare_to_budget when a monthly budget is provided.
- list_catalogue_services and get_pricing_rates help explain rates — use sparingly to save steps.
- When finished, reply in plain text (2-4 sentences): which variants fit the budget, the dominant cost driver of each, and which usage assumptions (e.g. assumed duration, assumed DB size) most affect the totals.`;

export async function runCostEstimatorAgent(input: {
  variants: ArchitectureVariant[];
  requirements: RequirementsModel;
  onToolCall?: CostEstimatorToolObserver;
}): Promise<{
  costs: CostEstimate[];
  summary: string;
  toolSteps: number;
}> {
  const ctx: PricingToolContext = {
    variants: input.variants,
    requirements: input.requirements,
    pricedByVariantId: new Map(),
  };

  const userPayload = {
    task: "Price every variant using tools, then compare to budget if set.",
    monthlyBudgetUsd: input.requirements.constraints.monthlyBudgetUsd,
    preferredRegions: input.requirements.constraints.preferredRegions,
    variants: input.variants.map((v) => ({
      id: v.id,
      name: v.name,
      provider: v.provider,
      strategy: v.strategy,
      componentCount: v.components.length,
      components: v.components.map((c) => ({
        id: c.id,
        serviceId: c.serviceId,
        serviceName: c.serviceName,
      })),
    })),
  };

  const { finalMessage, steps } = await runAgentTools({
    system: SYSTEM,
    user: JSON.stringify(userPayload, null, 2),
    tools: PRICING_OPENAI_TOOLS,
    label: "cost_estimator",
    maxSteps: parseCostEstimatorMaxSteps(),
    executeTool: (name, args) => executePricingTool(name, args, ctx),
    onToolCall: (info) => {
      input.onToolCall?.({
        toolName: info.toolName,
        arguments: info.arguments,
        resultSummary: info.resultSummary,
      });
    },
  });

  const costs: CostEstimate[] = [];
  for (const variant of input.variants) {
    let estimate = ctx.pricedByVariantId.get(variant.id);
    if (!estimate) {
      estimate = estimateVariantCost(variant, input.requirements);
      ctx.pricedByVariantId.set(variant.id, estimate);
    }
    costs.push(estimate);
  }

  return {
    costs,
    summary:
      finalMessage.trim() ||
      `Priced ${costs.length} variant(s) using catalogue tools.`,
    toolSteps: steps,
  };
}

export const COST_ESTIMATOR_META = {
  agentId: "cost_estimator" as const,
  agentName: AGENT_NAMES.cost_estimator,
  buildingId: AGENT_BUILDINGS.cost_estimator,
};