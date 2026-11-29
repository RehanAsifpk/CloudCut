import { describe, expect, it } from "vitest";

import { buildWorkloadInterpretation } from "@/lib/workload-interpretation";
import { buildRequirementsCoverage } from "@/lib/requirement-coverage";
import type { ArchitectureVariant, RequirementsModel } from "@/src/types";

function baseReq(
  overrides: Partial<RequirementsModel> = {},
): RequirementsModel {
  return {
    projectType: "platform",
    projectSummary: "User-described workload",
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
    ...overrides,
  };
}

describe("buildWorkloadInterpretation", () => {
  it("derives per-day from any stated monthly metric", () => {
    const wi = buildWorkloadInterpretation(
      baseReq({
        workloadMetrics: {
          monthlyJobRuns: 3000,
          statedInDescription: true,
        },
      }),
    );
    expect(wi.explicitMetrics.monthlyJobRuns).toBe(3000);
    expect(wi.derivedMetrics.monthlyJobRunsAveragePerDay).toBe(100);
  });

  it("never divides a daily figure by 30", () => {
    const wi = buildWorkloadInterpretation(
      baseReq({ workloadMetrics: { dailyDataVolumeGb: 200, statedInDescription: true } }),
    );
    expect(wi.explicitMetrics.dailyDataVolumeGb).toBe(200);
    expect(Object.values(wi.derivedMetrics)).not.toContain(6.67);
    expect(wi.derivedMetrics.monthlyDataVolumeGbDerived).toBe(6000);
  });

  it("does not inject domain-specific unknowns for interactive workloads", () => {
    const wi = buildWorkloadInterpretation(
      baseReq({
        requirements: {
          ...baseReq().requirements,
          backgroundJobs: false,
          frontend: true,
        },
        expectedUsers: { monthlyActiveUsers: 5000 },
      }),
    );
    expect(wi.unknowns.every((u) => !/qualified lead/i.test(u))).toBe(true);
  });
});

describe("requirement coverage — serverless worker", () => {
  it("marks background jobs met for Functions on worker logical id", () => {
    const variant: ArchitectureVariant = {
      id: "azure-cc",
      provider: "azure",
      name: "Cost-conscious",
      strategy: "cost-conscious",
      summary: "x",
      components: [
        {
          id: "w1",
          logicalComponentId: "background-worker",
          serviceId: "azure-functions",
          serviceName: "Azure Functions",
          purpose: "Process jobs",
          configuration: {},
          rationale: "Serverless worker",
          limitations: [],
        },
      ],
      assumptions: [],
      missingServicesOrPrices: [],
    };
    const rows = buildRequirementsCoverage(
      baseReq({
        workloadMetrics: {
          monthlyWorkUnits: 1500,
          statedInDescription: true,
        },
      }),
      variant,
    );
    const bg = rows.find((r) => r.requirement.includes("Background jobs"));
    expect(bg?.status).toBe("met");
    const vol = rows.find((r) => r.requirement.startsWith("Stated volume"));
    expect(vol?.status).toBe("partially_met");
  });
});

describe("stated MAU coverage", () => {
  it("covers stated MAU with neutral wording", () => {
    const variant: ArchitectureVariant = {
      id: "aws-api",
      provider: "aws",
      name: "API variant",
      strategy: "balanced",
      summary: "Public API",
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
      ],
      assumptions: [],
      missingServicesOrPrices: [],
    };
    const rows = buildRequirementsCoverage(
      baseReq({
        expectedUsers: { monthlyActiveUsers: 8000 },
        requirements: {
          ...baseReq().requirements,
          backgroundJobs: false,
          frontend: true,
        },
      }),
      variant,
    );
    const mau = rows.find((r) => r.requirement.includes("monthly Active Users"));
    expect(mau).toBeDefined();
    expect(mau?.explanation).toBeTruthy();
  });
});