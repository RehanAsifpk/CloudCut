import { describe, expect, it } from "vitest";

import { sanitizeReviewFindings } from "@/lib/reviewer-finding-quality";
import type { ArchitectureVariant, ReviewFinding } from "@/src/types";

const variant: ArchitectureVariant = {
  id: "aws-1",
  provider: "aws",
  name: "Pipeline",
  strategy: "balanced",
  summary: "Queue workers",
  components: [
    {
      id: "q1",
      logicalComponentId: "job-queue",
      serviceId: "aws-sqs",
      serviceName: "Amazon SQS",
      purpose: "Buffer jobs",
      configuration: {},
      rationale: "x",
      limitations: [],
    },
    {
      id: "w1",
      logicalComponentId: "worker",
      serviceId: "aws-ecs-fargate",
      serviceName: "Amazon ECS",
      purpose: "Process jobs",
      configuration: {},
      rationale: "x",
      limitations: [],
    },
  ],
  assumptions: [],
  missingServicesOrPrices: [],
};

describe("sanitizeReviewFindings", () => {
  it("drops vague redundancy findings", () => {
    const input: ReviewFinding[] = [
      {
        reviewer: "reliability",
        severity: "high",
        title: "Single point of failure",
        description: "If ECS fails, jobs stop.",
        affectedComponentIds: [],
        evidenceOrReasoning: "ECS used.",
        recommendation: "Add redundancy.",
        blocksRecommendation: true,
      },
    ];
    const out = sanitizeReviewFindings(input, variant);
    expect(out.length).toBe(1);
    expect(out[0]!.title).toContain("unspecified");
    expect(out[0]!.blocksRecommendation).toBe(false);
    expect(out[0]!.affectedComponentIds).toContain("w1");
  });

  it("removes ultra-generic latency stubs", () => {
    const out = sanitizeReviewFindings(
      [
        {
          reviewer: "performance",
          severity: "medium",
          title: "Potential Latency",
          description: "API may be slow.",
          affectedComponentIds: [],
          evidenceOrReasoning: "Maybe slow.",
          recommendation: "Optimize.",
          blocksRecommendation: false,
        },
      ],
      variant,
    );
    expect(out).toHaveLength(0);
  });
});