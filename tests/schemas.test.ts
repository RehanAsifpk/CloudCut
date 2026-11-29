import { describe, expect, it } from "vitest";

import {
  providerSchema,
  requirementsModelSchema,
  reviewRequestSchema,
} from "@/src/schemas";

const minimalRequirements = {
  projectType: "web application",
  projectSummary: "Customer-facing web application",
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
  workload: {
    trafficPattern: "bursty" as const,
    dataSensitivity: "medium" as const,
  },
  constraints: {
    providers: ["aws" as const],
    preferredRegions: ["us-east-1"],
    complianceRequirements: [],
    operationalComplexity: "medium" as const,
  },
  assumptions: [],
  unknowns: [],
  clarificationQuestions: [],
};

describe("requirementsModelSchema", () => {
  it("accepts a valid requirements model", () => {
    const result = requirementsModelSchema.safeParse(minimalRequirements);
    expect(result.success).toBe(true);
  });

  it("rejects more than three clarification questions", () => {
    const result = requirementsModelSchema.safeParse({
      ...minimalRequirements,
      clarificationQuestions: ["a?", "b?", "c?", "d?"],
    });
    expect(result.success).toBe(false);
  });
});

describe("providerSchema", () => {
  it("rejects gcp", () => {
    expect(providerSchema.safeParse("gcp").success).toBe(false);
  });
});

describe("reviewRequestSchema", () => {
  it("rejects empty project description", () => {
    const result = reviewRequestSchema.safeParse({
      projectDescription: "short",
      providers: ["aws"],
      constraints: {
        preferredRegions: [],
        complianceRequirements: [],
      },
    });
    expect(result.success).toBe(false);
  });
});