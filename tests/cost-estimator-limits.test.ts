import { afterEach, describe, expect, it } from "vitest";

import { parseCostEstimatorMaxSteps } from "@/lib/cost-estimator-limits";

describe("parseCostEstimatorMaxSteps", () => {
  const prev = process.env.COST_ESTIMATOR_MAX_STEPS;

  afterEach(() => {
    if (prev === undefined) {
      delete process.env.COST_ESTIMATOR_MAX_STEPS;
    } else {
      process.env.COST_ESTIMATOR_MAX_STEPS = prev;
    }
  });

  it("defaults to 16", () => {
    delete process.env.COST_ESTIMATOR_MAX_STEPS;
    expect(parseCostEstimatorMaxSteps()).toBe(16);
  });

  it("clamps to range 6–16", () => {
    process.env.COST_ESTIMATOR_MAX_STEPS = "8";
    expect(parseCostEstimatorMaxSteps()).toBe(8);
    process.env.COST_ESTIMATOR_MAX_STEPS = "99";
    expect(parseCostEstimatorMaxSteps()).toBe(16);
  });
});