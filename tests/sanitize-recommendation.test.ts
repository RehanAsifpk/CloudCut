import { describe, expect, it } from "vitest";

import { sanitizeRecommendationRationale } from "@/lib/sanitize-recommendation-rationale";
import type { ArchitectureVariant, RequirementsModel } from "@/src/types";

const requirements: RequirementsModel = {
  projectType: "api pipeline",
  projectSummary: "Third-party API integration workload",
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
    providers: ["aws", "azure"],
    preferredRegions: [],
    complianceRequirements: [],
    operationalComplexity: "low",
  },
  assumptions: [],
  unknowns: [],
  clarificationQuestions: [],
};

const variant: ArchitectureVariant = {
  id: "aws-balanced-1",
  provider: "aws",
  name: "AWS balanced",
  strategy: "balanced",
  summary: "s",
  components: [],
  assumptions: [],
  missingServicesOrPrices: [],
};

describe("sanitizeRecommendationRationale", () => {
  it("removes invented Azure ecosystem preference", () => {
    const out = sanitizeRecommendationRationale(
      "The AWS alternative does not leverage Azure's ecosystem, which is preferred.",
      requirements,
      variant,
    );
    expect(out.toLowerCase()).not.toContain("azure ecosystem");
  });
});