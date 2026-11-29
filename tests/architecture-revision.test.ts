import { describe, expect, it } from "vitest";

import {
  applyRevisionPlan,
  planRevisionsForVariant,
  verifyFindingAfterRevision,
} from "@/lib/architecture-revision";
import type {
  ArchitectureVariant,
  LogicalArchitecture,
  RequirementsModel,
  ReviewFinding,
} from "@/src/types";

const requirements: RequirementsModel = {
  projectType: "job processor",
  projectSummary: "Async jobs",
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
    preferredRegions: [],
    complianceRequirements: [],
    operationalComplexity: "low",
  },
  assumptions: [],
  unknowns: [],
  clarificationQuestions: [],
};

const logical: LogicalArchitecture = {
  summary: "Jobs",
  components: [
    {
      id: "background-job-queue",
      name: "Job queue",
      responsibility: "Buffer jobs",
      category: "messaging",
      dependsOn: [],
    },
    {
      id: "worker",
      name: "Worker",
      responsibility: "Process",
      category: "compute",
      dependsOn: ["background-job-queue"],
    },
  ],
  flows: [],
  unresolvedDesignQuestions: [],
};

const variant: ArchitectureVariant = {
  id: "aws-balanced-1",
  provider: "aws",
  name: "Balanced",
  strategy: "balanced",
  summary: "API and worker without queue",
  components: [
    {
      id: "api1",
      logicalComponentId: "api-backend",
      serviceId: "aws-lambda",
      serviceName: "AWS Lambda",
      purpose: "API",
      configuration: {},
      rationale: "x",
      limitations: [],
    },
    {
      id: "w1",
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

const queueFinding: ReviewFinding = {
  reviewer: "reliability",
  severity: "medium",
  title: "Async path needs DLQ and retry policy",
  description: "Workers lack durable queue buffering.",
  affectedComponentIds: ["w1"],
  evidenceOrReasoning: "No SQS component.",
  recommendation: "Add SQS and configure DLQ.",
  blocksRecommendation: false,
};

describe("architecture-revision", () => {
  it("plans and adds queue component from catalogue", () => {
    const plan = planRevisionsForVariant(
      variant,
      [queueFinding],
      logical,
      requirements,
    );
    expect(plan.actions.some((a) => a.type === "add_component")).toBe(true);
    const applied = applyRevisionPlan(variant, plan);
    expect(applied.variant.components.some((c) => c.serviceId === "aws-sqs")).toBe(
      true,
    );
    expect(applied.appliedDescriptions.length).toBeGreaterThan(0);
  });

  it("verifies addressed when topic absent after revision", () => {
    const status = verifyFindingAfterRevision({
      findingTitle: queueFinding.title,
      topicBefore: "async-queue-reliability",
      findingsAfter: [],
      appliedDescriptions: ["Added Amazon SQS"],
      skippedReasons: [],
    });
    expect(status).toBe("addressed");
  });
});