import { describe, expect, it } from "vitest";

import { estimateVariantCost } from "@/src/pricing/estimate-for-variant";
import { deriveComponentUsage } from "@/src/pricing/usage-heuristics";
import type { ArchitectureVariant, RequirementsModel } from "@/src/types";

const asyncRequirements = (
  workUnits?: number,
): RequirementsModel => ({
  projectType: "processor",
  projectSummary: "Queued batch processing",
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
    preferredRegions: ["us-east-1"],
    complianceRequirements: [],
    operationalComplexity: "low",
  },
  workloadMetrics:
    workUnits !== undefined
      ? { monthlyWorkUnits: workUnits, statedInDescription: true }
      : undefined,
  assumptions: [],
  unknowns: [],
  clarificationQuestions: [],
});

const variant: ArchitectureVariant = {
  id: "aws-pipe-1",
  provider: "aws",
  name: "Pipeline",
  strategy: "balanced",
  summary: "Queue workers",
  components: [
    {
      id: "q",
      logicalComponentId: "background-job-queue",
      serviceId: "aws-sqs",
      serviceName: "Amazon SQS",
      purpose: "Buffer",
      configuration: {},
      rationale: "x",
      limitations: [],
    },
    {
      id: "w",
      logicalComponentId: "worker",
      serviceId: "aws-ecs-fargate",
      serviceName: "Amazon ECS",
      purpose: "Process jobs",
      configuration: {},
      rationale: "x",
      limitations: [],
    },
  ],
  assumptions: [],
  missingServicesOrPrices: [],
};

describe("pricing usage transparency (P7)", () => {
  it("ties queue messages to stated monthlyWorkUnits", () => {
    const req = asyncRequirements(1500);
    const sqs = deriveComponentUsage(variant, "aws-sqs", req);
    expect(sqs.usageAssumptions.monthlyWorkUnits).toBe(1500);
    expect(sqs.usageAssumptions.queueMessagesPerMonth).toBe(1500);
    expect(sqs.usage.dimensions.requests).toBe(4500);
    expect(sqs.usageAssumptions.averageProcessingOperationsPerUnit).toBeNull();
    expect(sqs.warnings.some((w) => /api calls/i.test(w))).toBe(true);
  });

  it("marks worker hours as derived from throughput with unknown duration", () => {
    const req = asyncRequirements(1500);
    const worker = deriveComponentUsage(variant, "aws-ecs-fargate", req);
    // 1,500 items × 120 s assumed ÷ 3,600 = 50 task-hours, scale-to-zero between items
    expect(worker.usageAssumptions.workerExecutionHours).toBe(50);
    expect(worker.usageAssumptions.averageProcessingDurationPerUnit).toBeNull();
    expect(worker.confidence).toBe("medium");
  });

  it("exposes per-component confidence and warnings on estimate", () => {
    const estimate = estimateVariantCost(variant, asyncRequirements(1500));
    const queueLine = estimate.components.find((c) =>
      c.serviceName.includes("SQS"),
    );
    expect(queueLine?.estimateConfidence).toBeDefined();
    expect(queueLine?.usageAssumptions.monthlyWorkUnits).toBe(1500);
    expect(
      estimate.components.some(
        (c) => (c.warnings?.length ?? 0) > 0 || c.estimateConfidence === "low",
      ),
    ).toBe(true);
  });

  it("uses low confidence when async throughput is missing", () => {
    const sqs = deriveComponentUsage(variant, "aws-sqs", asyncRequirements());
    expect(sqs.confidence).toBe("low");
    expect(sqs.warnings.some((w) => /unknown/i.test(w))).toBe(true);
  });
});