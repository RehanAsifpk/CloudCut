import { describe, expect, it } from "vitest";

import { mergeStructurallySimilarVariants } from "@/src/providers/merge-similar-variants";
import type { ArchitectureVariant } from "@/src/types";

const baseComponents = [
  {
    id: "c1",
    logicalComponentId: "a",
    serviceId: "aws-lambda",
    serviceName: "Lambda",
    purpose: "x",
    configuration: {},
    rationale: "x",
    limitations: [],
  },
  {
    id: "c2",
    logicalComponentId: "b",
    serviceId: "aws-rds",
    serviceName: "RDS",
    purpose: "x",
    configuration: {},
    rationale: "x",
    limitations: [],
  },
];

describe("mergeStructurallySimilarVariants", () => {
  it("drops duplicate service signatures", () => {
    const variants: ArchitectureVariant[] = [
      {
        id: "v1",
        provider: "aws",
        name: "A",
        strategy: "balanced",
        summary: "s",
        components: baseComponents,
        assumptions: [],
        missingServicesOrPrices: [],
      },
      {
        id: "v2",
        provider: "aws",
        name: "B",
        strategy: "cost-conscious",
        summary: "s",
        components: [...baseComponents],
        assumptions: [],
        missingServicesOrPrices: [],
      },
    ];
    expect(mergeStructurallySimilarVariants(variants)).toHaveLength(1);
  });
});