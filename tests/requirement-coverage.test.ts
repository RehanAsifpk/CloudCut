import { describe, expect, it } from "vitest";

import { buildRequirementsCoverage, coverageScore } from "@/lib/requirement-coverage";
import type { ArchitectureVariant, RequirementsModel } from "@/src/types";

const requirements: RequirementsModel = {
  projectType: "job processor",
  projectSummary: "Durable worker pipeline",
  expectedUsers: {},
  requirements: {
    frontend: false,
    apiBackend: true,
    relationalDatabase: true,
    objectStorage: false,
    authentication: false,
    paymentProcessing: false,
    backgroundJobs: true,
    notifications: false,
    caching: false,
    analytics: false,
  },
  workload: { trafficPattern: "steady", dataSensitivity: "medium" },
  constraints: {
    providers: ["aws"],
    monthlyBudgetUsd: 300,
    preferredRegions: [],
    complianceRequirements: [],
    operationalComplexity: "low",
  },
  assumptions: [],
  unknowns: [],
  clarificationQuestions: [],
  explicitRequirements: ["Deduplicate work records"],
};

const variant: ArchitectureVariant = {
  id: "v1",
  provider: "aws",
  name: "V1",
  strategy: "balanced",
  summary: "deduplicate in worker",
  components: [
    {
      id: "c1",
      logicalComponentId: "workers",
      serviceId: "aws-lambda",
      serviceName: "Lambda",
      purpose: "worker",
      configuration: {},
      rationale: "x",
      limitations: [],
    },
    {
      id: "c2",
      logicalComponentId: "queue",
      serviceId: "aws-sqs",
      serviceName: "SQS",
      purpose: "queue",
      configuration: {},
      rationale: "x",
      limitations: [],
    },
    {
      id: "c3",
      logicalComponentId: "db",
      serviceId: "aws-rds",
      serviceName: "RDS",
      purpose: "db",
      configuration: {},
      rationale: "x",
      limitations: [],
    },
  ],
  assumptions: [],
  missingServicesOrPrices: [],
};

describe("requirement-coverage", () => {
  it("marks capability rows from booleans", () => {
    const rows = buildRequirementsCoverage(requirements, variant);
    expect(rows.some((r) => r.requirement.includes("Background"))).toBe(true);
    expect(coverageScore(rows)).toBeGreaterThan(50);
  });
});