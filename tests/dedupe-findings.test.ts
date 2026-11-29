import { describe, expect, it } from "vitest";

import { dedupeFindings } from "@/lib/dedupe-findings";
import type { ReviewFinding } from "@/src/types";

const base = (partial: Partial<ReviewFinding>): ReviewFinding => ({
  reviewer: "security_reliability",
  severity: "medium",
  title: "t",
  description: "d",
  affectedComponentIds: [],
  evidenceOrReasoning: "e",
  recommendation: "r",
  blocksRecommendation: false,
  ...partial,
});

describe("dedupeFindings", () => {
  it("merges data sensitivity phrasing", () => {
    const out = dedupeFindings([
      base({
        title: "Data Sensitivity Handling",
        recommendation: "Enable encryption at rest and in transit.",
        severity: "medium",
      }),
      base({
        title: "Data Sensitivity Management",
        recommendation: "Enforce encryption and restrict database access.",
        severity: "high",
      }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]!.severity).toBe("high");
  });

  it("keeps unrelated findings", () => {
    const out = dedupeFindings([
      base({ title: "API latency under burst", reviewer: "performance" }),
      base({ title: "DLQ missing", reviewer: "reliability" }),
    ]);
    expect(out).toHaveLength(2);
  });
});