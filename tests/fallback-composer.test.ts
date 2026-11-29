import { describe, expect, it } from "vitest";

import { buildVariantScoreEntry } from "@/src/agents/fallback-composer";
import type { ArchitectureVariant, CostEstimate } from "@/src/types";

const variant = (id: string, strategy: ArchitectureVariant["strategy"]): ArchitectureVariant => ({
  id,
  provider: "aws",
  name: `Variant ${id}`,
  strategy,
  summary: "Test",
  components: [
    {
      id: "c1",
      logicalComponentId: "api",
      serviceId: "aws-lambda",
      serviceName: "AWS Lambda",
      purpose: "API",
      configuration: {},
      rationale: "Serverless",
      limitations: [],
    },
    {
      id: "c2",
      logicalComponentId: "db",
      serviceId: "aws-rds",
      serviceName: "Amazon RDS",
      purpose: "Database",
      configuration: {},
      rationale: "Managed SQL",
      limitations: [],
    },
    {
      id: "c3",
      logicalComponentId: "cdn",
      serviceId: "aws-cloudfront",
      serviceName: "CloudFront",
      purpose: "CDN",
      configuration: {},
      rationale: "Edge",
      limitations: [],
    },
    {
      id: "c4",
      logicalComponentId: "auth",
      serviceId: "aws-cognito",
      serviceName: "Cognito",
      purpose: "Auth",
      configuration: {},
      rationale: "Managed auth",
      limitations: [],
    },
  ],
  assumptions: [],
  missingServicesOrPrices: [],
});

const cost = (variantId: string, usd: number): CostEstimate => ({
  variantId,
  region: "us-east-1",
  estimateQuality: "indicative",
  currency: "USD",
  pricingSnapshotDate: "2026-01-01",
  components: [],
  exclusions: [],
  warnings: [],
  totalMonthlyExpectedUsd: usd,
  totalMonthlyLowUsd: usd * 0.9,
  totalMonthlyHighUsd: usd * 1.1,
});

describe("buildVariantScoreEntry", () => {
  it("differentiates variants by cost and strategy", () => {
    const a = buildVariantScoreEntry(
      variant("a", "balanced"),
      cost("a", 100),
      [],
      300,
    );
    const b = buildVariantScoreEntry(
      variant("b", "cost-conscious"),
      cost("b", 250),
      [],
      300,
    );
    expect(a.scorecard.overall).not.toBe(b.scorecard.overall);
    expect(a.scorecard.explanation).toContain("Lambda");
  });
});