import { describe, expect, it } from "vitest";

import { mergeComposerVariantScores } from "@/lib/merge-composer-scores";
import type { ComposerScores } from "@/src/agents/report-composer";
import type { ArchitectureVariant, CostEstimate } from "@/src/types";

const variant = (id: string): ArchitectureVariant => ({
  id,
  provider: "aws",
  name: id,
  strategy: "balanced",
  summary: "Test",
  components: [
    {
      id: "c1",
      logicalComponentId: "api",
      serviceId: "aws-lambda",
      serviceName: "Lambda",
      purpose: "API",
      configuration: {},
      rationale: "x",
      limitations: [],
    },
    {
      id: "c2",
      logicalComponentId: "db",
      serviceId: "aws-rds",
      serviceName: "RDS",
      purpose: "DB",
      configuration: {},
      rationale: "x",
      limitations: [],
    },
    {
      id: "c3",
      logicalComponentId: "cdn",
      serviceId: "aws-cloudfront",
      serviceName: "CF",
      purpose: "CDN",
      configuration: {},
      rationale: "x",
      limitations: [],
    },
    {
      id: "c4",
      logicalComponentId: "auth",
      serviceId: "aws-cognito",
      serviceName: "Cognito",
      purpose: "Auth",
      configuration: {},
      rationale: "x",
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
});

describe("mergeComposerVariantScores", () => {
  it("replaces flat 50/50 composer scores", () => {
    const flat: ComposerScores = {
      recommendedVariantId: "a",
      recommendationRationale: "test",
      crossVariantRisks: [],
      implementationRoadmap: [],
      variantScores: [
        {
          variantId: "a",
          requirementsCoverage: [],
          scorecard: {
            cost: 50,
            performance: 50,
            reliability: 50,
            security: 50,
            operationalSimplicity: 50,
            overall: 50,
            explanation: "x",
          },
        },
        {
          variantId: "b",
          requirementsCoverage: [],
          scorecard: {
            cost: 50,
            performance: 50,
            reliability: 50,
            security: 50,
            operationalSimplicity: 50,
            overall: 50,
            explanation: "x",
          },
        },
      ],
    };
    const merged = mergeComposerVariantScores(
      flat,
      [variant("a"), variant("b")],
      [cost("a", 100), cost("b", 300)],
      {},
      {
        projectType: "web application",
        projectSummary: "x",
        expectedUsers: {},
        requirements: {
          frontend: true,
          apiBackend: true,
          relationalDatabase: true,
          objectStorage: true,
          authentication: true,
          paymentProcessing: false,
          backgroundJobs: false,
          notifications: false,
          caching: false,
          analytics: false,
        },
        workload: { trafficPattern: "steady", dataSensitivity: "low" },
        constraints: {
          providers: ["aws"],
          monthlyBudgetUsd: 150,
          preferredRegions: [],
          complianceRequirements: [],
          operationalComplexity: "medium",
        },
        assumptions: [],
        unknowns: [],
        clarificationQuestions: [],
      },
    );
    const scores = merged.variantScores.map((s) => s.scorecard.overall);
    expect(new Set(scores).size).toBeGreaterThan(1);
  });
});