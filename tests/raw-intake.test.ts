import { describe, expect, it } from "vitest";

import {
  buildReviewIntakeFromRaw,
  hasExplicitProviderPreference,
  parseBudgetUsdFromText,
  parseProvidersFromText,
} from "@/lib/review-intake";

describe("raw intake", () => {
  it("defaults to AWS + Azure compare when cloud not specified", () => {
    expect(parseProvidersFromText("SaaS app with auth and Postgres")).toEqual([
      "aws",
      "azure",
    ]);
    expect(
      hasExplicitProviderPreference("SaaS app with auth and Postgres"),
    ).toBe(false);
  });

  it("marks explicit provider wording", () => {
    expect(hasExplicitProviderPreference("Compare AWS and Azure")).toBe(true);
    expect(hasExplicitProviderPreference("Azure only in EU")).toBe(true);
  });

  it("detects AWS-only wording", () => {
    expect(parseProvidersFromText("Deploy on AWS Lambda only")).toEqual(["aws"]);
  });

  it("parses monthly budget from prose", () => {
    expect(parseBudgetUsdFromText("Budget is $300/mo for MVP")).toBe(300);
  });

  it("builds intake from raw description", () => {
    const intake = buildReviewIntakeFromRaw(
      "Web app on AWS with $500 monthly budget and 2000 users.",
    );
    expect(intake.providers).toEqual(["aws"]);
    expect(intake.monthlyBudgetUsd).toBe(500);
    expect(intake.peakConcurrentUsers).toBe(2000);
  });
});