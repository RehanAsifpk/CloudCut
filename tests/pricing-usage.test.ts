import { describe, expect, it } from "vitest";

import { pickRegionForProvider } from "@/src/pricing/region";
import { usageForComponent } from "@/src/pricing/usage-heuristics";
import type { ArchitectureVariant, RequirementsModel } from "@/src/types";

const requirements: RequirementsModel = {
  projectType: "web application",
  projectSummary: "Public API",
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
    caching: false,
    analytics: false,
  },
  workload: { trafficPattern: "bursty", dataSensitivity: "medium" },
  constraints: {
    providers: ["aws", "azure"],
    monthlyBudgetUsd: 300,
    preferredRegions: ["us-east-1", "eastus"],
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
  name: "AWS",
  strategy: "balanced",
  summary: "s",
  components: [],
  assumptions: [],
  missingServicesOrPrices: [],
};

describe("pricing usage enhancements", () => {
  it("picks provider-appropriate regions", () => {
    expect(pickRegionForProvider("aws", ["us-east-1", "eastus"])).toBe(
      "us-east-1",
    );
    expect(pickRegionForProvider("azure", ["us-east-1", "eastus"])).toBe(
      "eastus",
    );
  });

  it("models email volume as a count of emails, not a request proxy", () => {
    const ses = usageForComponent(variant, "aws-ses", requirements);
    // 10K MAU × 2 notification emails per user
    expect(ses.dimensions.emails).toBe(20_000);
  });

  it("uses stated monthlyEmails when given", () => {
    const ses = usageForComponent(variant, "aws-ses", {
      ...requirements,
      workloadMetrics: { monthlyEmails: 1_200, statedInDescription: true },
    });
    expect(ses.dimensions.emails).toBe(1_200);
  });
});