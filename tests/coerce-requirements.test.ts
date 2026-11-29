import { describe, expect, it } from "vitest";

import {
  preprocessRequirementsOutput,
  requirementsFromLlmSchema,
} from "@/src/schemas/coerce-requirements";

describe("preprocessRequirementsOutput", () => {
  it("coerces numeric expectedUsers and partial requirements", () => {
    const coerced = preprocessRequirementsOutput({
      projectType: "web application",
      projectSummary: "User portal",
      expectedUsers: 10_000,
      requirements: { frontend: true, apiBackend: true },
      workload: "bursty sales",
      constraints: { monthlyBudgetUsd: 300 },
      assumptions: { region: "US assumed" },
      unknowns: [],
      clarificationQuestions: [],
    });
    const parsed = requirementsFromLlmSchema.safeParse(coerced);
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      return;
    }
    expect(parsed.data.expectedUsers.monthlyActiveUsers).toBe(10_000);
    expect(parsed.data.requirements.paymentProcessing).toBe(false);
    expect(parsed.data.workload.trafficPattern).toBe("bursty");
    expect(parsed.data.assumptions).toContain("US assumed");
  });
});