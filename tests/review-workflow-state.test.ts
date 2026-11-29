import { describe, expect, it } from "vitest";

import { initWorkflowState } from "@/src/orchestration/review-workflow-state";

describe("initWorkflowState", () => {
  it("starts at requirements with empty pipeline data", () => {
    const state = initWorkflowState({
      projectDescription:
        "A batch pipeline ingesting 10 GB per day with Postgres and dashboards.",
      providers: ["aws", "azure"],
      constraints: {
        preferredRegions: [],
        complianceRequirements: [],
        monthlyBudgetUsd: 500,
      },
    });
    expect(state.nextStep).toBe("requirements");
    expect(state.variants).toEqual([]);
    expect(state.bundles).toEqual([]);
    expect(state.allowedProviders).toEqual(["aws", "azure"]);
  });
});