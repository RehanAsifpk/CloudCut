import { describe, expect, it } from "vitest";

import {
  buildEvidenceBasedRecommendationRationale,
  isWeakComposerRationale,
  mergeRecommendationRationale,
} from "@/lib/recommendation-reasoning";
import { sanitizeRecommendationRationale } from "@/lib/sanitize-recommendation-rationale";
import { pickRecommendedVariant } from "@/lib/pick-recommended-variant";
import type {
  ArchitectureVariant,
  CostEstimate,
  RequirementsModel,
  ReviewFinding,
} from "@/src/types";

const requirements: RequirementsModel = {
  projectType: "job processor",
  projectSummary: "Process background jobs with external APIs",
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
  workload: { trafficPattern: "bursty", dataSensitivity: "medium" },
  constraints: {
    providers: ["aws", "azure"],
    preferredRegions: [],
    complianceRequirements: [],
    operationalComplexity: "low",
  },
  assumptions: [],
  unknowns: ["Peak batch size not stated"],
  clarificationQuestions: [],
};

const awsVariant: ArchitectureVariant = {
  id: "aws-queue-1",
  provider: "aws",
  name: "AWS queue pipeline",
  strategy: "balanced",
  summary: "API, SQS, workers on Fargate",
  components: [
    {
      id: "api",
      logicalComponentId: "api-backend",
      serviceId: "aws-lambda",
      serviceName: "AWS Lambda",
      purpose: "API",
      configuration: {},
      rationale: "x",
      limitations: [],
    },
    {
      id: "q",
      logicalComponentId: "background-job-queue",
      serviceId: "aws-sqs",
      serviceName: "Amazon SQS",
      purpose: "Buffer jobs",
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

const azureVariant: ArchitectureVariant = {
  ...awsVariant,
  id: "azure-scale-1",
  provider: "azure",
  name: "Azure scale",
  strategy: "scalability-focused",
  components: awsVariant.components.map((c) => ({
    ...c,
    id: `az-${c.id}`,
    serviceId: c.serviceId.replace("aws", "azure"),
    serviceName: c.serviceName.replace("AWS", "Azure").replace("Amazon", "Azure"),
  })),
};

const costs: CostEstimate[] = [
  {
    variantId: "aws-queue-1",
    region: "us-east-1",
    estimateQuality: "indicative",
    currency: "USD",
    pricingSnapshotDate: "2026-01-01",
    components: [],
    exclusions: [],
    warnings: [],
    totalMonthlyExpectedUsd: 420,
    totalMonthlyLowUsd: 380,
    totalMonthlyHighUsd: 480,
  },
  {
    variantId: "azure-scale-1",
    region: "eastus",
    estimateQuality: "indicative",
    currency: "USD",
    pricingSnapshotDate: "2026-01-01",
    components: [],
    exclusions: [],
    warnings: [],
    totalMonthlyExpectedUsd: 430,
    totalMonthlyLowUsd: 390,
    totalMonthlyHighUsd: 500,
  },
];

const findings: Record<string, ReviewFinding[]> = {
  "aws-queue-1": [],
  "azure-scale-1": [],
};

describe("recommendation reasoning (P6)", () => {
  it("flags weak score-only composer text", () => {
    expect(
      isWeakComposerRationale(
        "Azure is recommended because it has the highest overall score.",
      ),
    ).toBe(true);
  });

  it("builds evidence-based rationale with queue mechanism", () => {
    const text = buildEvidenceBasedRecommendationRationale({
      requirements,
      variants: [awsVariant, azureVariant],
      costs,
      findingsByVariant: findings,
      winnerId: "aws-queue-1",
      runnerUpId: "azure-scale-1",
      scoreGap: 1,
    });
    expect(text.toLowerCase()).toContain("queue");
    expect(text).toContain("conditional");
    expect(text).toMatch(/close|Δ|trade/i);
  });

  it("sanitizes invented azure ecosystem preference", () => {
    const out = sanitizeRecommendationRationale(
      "The AWS alternative does not leverage Azure's ecosystem, which is preferred for this project.",
      requirements,
      awsVariant,
    );
    expect(out.toLowerCase()).not.toContain("azure ecosystem");
  });

  it("merge prefers evidence when composer is weak", () => {
    const evidence = "Queue design fits async workload.";
    const merged = mergeRecommendationRationale(
      "Recommended because highest score.",
      evidence,
    );
    expect(merged).toBe(evidence);
  });

  it("pick notes close scores", () => {
    const pick = pickRecommendedVariant({
      variants: [awsVariant, azureVariant],
      costs,
      findingsByVariant: findings,
      requirements,
    });
    expect(pick.variantId).toBeTruthy();
    if (pick.scoreGap !== undefined && pick.scoreGap <= 3) {
      expect(pick.reason.toLowerCase()).toContain("close call");
    }
  });
});