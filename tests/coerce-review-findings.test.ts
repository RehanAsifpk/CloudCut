import { describe, expect, it } from "vitest";

import { combinedReviewFromLlmSchema } from "@/src/schemas/coerce-review-findings";

describe("combinedReviewFromLlmSchema", () => {
  it("fills missing description and recommendation fields", () => {
    const parsed = combinedReviewFromLlmSchema.safeParse({
      findings: [
        {
          title: "Spike risk",
          summary: "Sales events may overload API tier",
          severity: "medium",
          type: "performance",
        },
      ],
    });
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      return;
    }
    expect(parsed.data.findings[0]?.description.length).toBeGreaterThan(0);
    expect(parsed.data.findings[0]?.recommendation.length).toBeGreaterThan(0);
  });
});