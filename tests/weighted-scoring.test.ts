import { describe, expect, it } from "vitest";

import { computeWeightedScorecard } from "@/lib/weighted-scoring";
import type { ArchitectureVariant, RequirementsModel } from "@/src/types";

const requirements: RequirementsModel = {
  projectType: "job processor",
  projectSummary: "Scheduled API processing",
  expectedUsers: {},
  requirements: {
    frontend: false,
    apiBackend: true,
    relationalDatabase: true,
    objectStorage: true,
    authentication: false,
    paymentProcessing: false,
    backgroundJobs: true,
    notifications: true,
    caching: false,
    analytics: false,
  },
  workload: { trafficPattern: "steady", dataSensitivity: "medium" },
  constraints: {
    providers: ["aws"],
    monthlyBudgetUsd: 300,
    preferredRegions: ["us-east-1"],
    complianceRequirements: [],
    operationalComplexity: "low",
  },
  assumptions: [],
  unknowns: [],
  clarificationQuestions: [],
};

const variant = (
  id: string,
  strategy: ArchitectureVariant["strategy"],
): ArchitectureVariant => ({
  id,
  provider: "aws",
  name: id,
  strategy,
  summary: "Test",
  components: Array.from({ length: 6 }, (_, i) => ({
    id: `c${i}`,
    logicalComponentId: `l${i}`,
    serviceId: `aws-svc-${i}`,
    serviceName: `Svc ${i}`,
    purpose: "x",
    configuration: {},
    rationale: "x",
    limitations: [],
  })),
  assumptions: [],
  missingServicesOrPrices: [],
});

describe("computeWeightedScorecard", () => {
  it("differentiates strategies", () => {
    const a = computeWeightedScorecard({
      variant: variant("a", "cost-conscious"),
      cost: {
        variantId: "a",
        region: "us-east-1",
        estimateQuality: "indicative",
        currency: "USD",
        pricingSnapshotDate: "2026-01-01",
        components: [],
        exclusions: [],
        warnings: [],
        totalMonthlyExpectedUsd: 240,
      },
      findings: [],
      requirements,
    });
    const b = computeWeightedScorecard({
      variant: variant("b", "scalability-focused"),
      cost: {
        variantId: "b",
        region: "us-east-1",
        estimateQuality: "indicative",
        currency: "USD",
        pricingSnapshotDate: "2026-01-01",
        components: [],
        exclusions: [],
        warnings: [],
        totalMonthlyExpectedUsd: 420,
      },
      findings: [],
      requirements,
    });
    expect(a.scorecard.overall).not.toBe(b.scorecard.overall);
    expect(a.scorecard.cost).toBeGreaterThan(b.scorecard.cost);
  });
});