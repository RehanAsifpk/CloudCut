import { describe, expect, it } from "vitest";

import {
  buildVariantFlowDiagram,
  flowDiagramToMermaid,
} from "@/lib/build-variant-flow-diagram";
import type { ArchitectureVariant } from "@/src/types";

const variant: ArchitectureVariant = {
  id: "aws-balanced-1",
  provider: "aws",
  name: "Test",
  strategy: "balanced",
  summary: "x",
  components: [
    {
      id: "c1",
      logicalComponentId: "api-backend",
      serviceId: "aws-lambda",
      serviceName: "Lambda",
      purpose: "API",
      configuration: {},
      rationale: "x",
      limitations: [],
    },
    {
      id: "c2",
      logicalComponentId: "job-queue",
      serviceId: "aws-sqs",
      serviceName: "SQS",
      purpose: "Queue",
      configuration: {},
      rationale: "x",
      limitations: [],
    },
  ],
  assumptions: [],
  missingServicesOrPrices: [],
};

describe("buildVariantFlowDiagram", () => {
  it("produces nodes and edges", () => {
    const model = buildVariantFlowDiagram(variant, {
      summary: "s",
      components: [],
      flows: [
        { from: "api-backend", to: "job-queue", description: "enqueue jobs" },
      ],
      unresolvedDesignQuestions: [],
    });
    expect(model.nodes.length).toBeGreaterThan(1);
    expect(model.edges.length).toBeGreaterThan(0);
    expect(flowDiagramToMermaid(model)).toContain("flowchart LR");
  });
});