import { describe, expect, it } from "vitest";

import {
  isAsyncWorkload,
  primaryMonthlyThroughput,
  resolveStatedThroughput,
} from "@/lib/workload-metrics";
import type { RequirementsModel } from "@/src/types";

const req = (
  partial: Partial<RequirementsModel> = {},
): RequirementsModel => ({
  projectType: "app",
  projectSummary: "Generic SaaS",
  expectedUsers: {},
  requirements: {
    frontend: true,
    apiBackend: true,
    relationalDatabase: true,
    objectStorage: false,
    authentication: false,
    paymentProcessing: false,
    backgroundJobs: false,
    notifications: false,
    caching: false,
    analytics: false,
  },
  workload: { trafficPattern: "steady", dataSensitivity: "low" },
  constraints: {
    providers: ["aws"],
    preferredRegions: [],
    complianceRequirements: [],
    operationalComplexity: "medium",
  },
  assumptions: [],
  unknowns: [],
  clarificationQuestions: [],
  ...partial,
});

describe("workload-metrics", () => {
  it("detects async workload from flags not keywords", () => {
    expect(
      isAsyncWorkload(
        req({ projectSummary: "batch keyword in summary only" }), // keyword alone
      ),
    ).toBe(false);
    expect(
      isAsyncWorkload(
        req({
          requirements: { ...req().requirements, backgroundJobs: true },
        }),
      ),
    ).toBe(true);
  });

  it("reads throughput only from structured metrics", () => {
    expect(
      primaryMonthlyThroughput(
        req({
          projectSummary: "1,500 widgets per month in text only",
        }),
      ),
    ).toBeUndefined();
    expect(
      primaryMonthlyThroughput(
        req({
          workloadMetrics: { monthlyJobRuns: 9000, statedInDescription: true },
        }),
      ),
    ).toBe(9000);
    expect(
      primaryMonthlyThroughput(
        req({
          workloadMetrics: { monthlyWorkUnits: 1500, statedInDescription: true },
        }),
      ),
    ).toBe(1500);
    expect(
      resolveStatedThroughput(
        req({
          workloadMetrics: {
            monthlyInvoices: 2200,
            statedInDescription: true,
          },
        }),
      )?.metricKey,
    ).toBe("monthlyInvoices");
  });
});