import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULT_STEP_BUDGET_MS,
  parseStepBudgetMs,
  WORKFLOW_BUDGET_MAX_MS,
  WORKFLOW_BUDGET_MIN_MS,
} from "@/lib/review-workflow-budget";

describe("parseStepBudgetMs", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("uses the same default regardless of NODE_ENV", () => {
    vi.stubEnv("REVIEW_STEP_BUDGET_MS", "");
    vi.stubEnv("NODE_ENV", "development");
    expect(parseStepBudgetMs()).toBe(DEFAULT_STEP_BUDGET_MS);
    vi.stubEnv("NODE_ENV", "production");
    expect(parseStepBudgetMs()).toBe(DEFAULT_STEP_BUDGET_MS);
  });

  it("respects REVIEW_STEP_BUDGET_MS when set", () => {
    vi.stubEnv("REVIEW_STEP_BUDGET_MS", "120000");
    expect(parseStepBudgetMs()).toBe(120_000);
  });

  it("falls back to default when below minimum", () => {
    vi.stubEnv("REVIEW_STEP_BUDGET_MS", String(WORKFLOW_BUDGET_MIN_MS - 1));
    expect(parseStepBudgetMs()).toBe(DEFAULT_STEP_BUDGET_MS);
  });

  it("caps REVIEW_STEP_BUDGET_MS at the platform max", () => {
    vi.stubEnv("REVIEW_STEP_BUDGET_MS", "600000");
    expect(parseStepBudgetMs()).toBe(WORKFLOW_BUDGET_MAX_MS);
  });
});