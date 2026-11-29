import { describe, expect, it } from "vitest";

import {
  executePricingTool,
  type PricingToolContext,
} from "@/src/pricing/pricing-tools";
import type { ArchitectureVariant, RequirementsModel } from "@/src/types";

const requirements: RequirementsModel = {
  projectType: "web application",
  projectSummary: "Hosted API",
  expectedUsers: { monthlyActiveUsers: 10_000 },
  requirements: {
    frontend: true,
    apiBackend: true,
    relationalDatabase: true,
    objectStorage: true,
    authentication: true,
    paymentProcessing: true,
    backgroundJobs: true,
    notifications: true,
    caching: true,
    analytics: false,
  },
  workload: { trafficPattern: "bursty", dataSensitivity: "medium" },
  constraints: {
    providers: ["aws"],
    monthlyBudgetUsd: 300,
    preferredRegions: ["us-east-1"],
    complianceRequirements: [],
    operationalComplexity: "medium",
  },
  assumptions: [],
  unknowns: [],
  clarificationQuestions: [],
};

const variant: ArchitectureVariant = {
  id: "aws-balanced-1",
  provider: "aws",
  name: "Balanced AWS",
  strategy: "balanced",
  summary: "Managed services",
  components: [
    {
      id: "c1",
      logicalComponentId: "api",
      serviceId: "aws-lambda",
      serviceName: "AWS Lambda",
      purpose: "API",
      configuration: {},
      rationale: "Serverless API",
      limitations: [],
    },
  ],
  assumptions: [],
  missingServicesOrPrices: [],
};

describe("pricing tools", () => {
  it("prices a variant via price_variant tool", () => {
    const ctx: PricingToolContext = {
      variants: [variant],
      requirements,
      pricedByVariantId: new Map(),
    };
    const out = executePricingTool(
      "price_variant",
      { variantId: "aws-balanced-1" },
      ctx,
    ) as { totalMonthlyExpectedUsd?: number };
    expect(out.totalMonthlyExpectedUsd).toBeGreaterThan(0);
    expect(ctx.pricedByVariantId.has("aws-balanced-1")).toBe(true);
  });

  it("compare_to_budget uses priced variant", () => {
    const ctx: PricingToolContext = {
      variants: [variant],
      requirements,
      pricedByVariantId: new Map(),
    };
    executePricingTool("price_variant", { variantId: "aws-balanced-1" }, ctx);
    const cmp = executePricingTool(
      "compare_to_budget",
      { variantId: "aws-balanced-1" },
      ctx,
    ) as { withinBudget: boolean | null };
    expect(cmp.withinBudget).not.toBeNull();
  });
});