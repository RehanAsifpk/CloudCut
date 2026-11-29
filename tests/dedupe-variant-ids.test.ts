import { describe, expect, it } from "vitest";

import { dedupeVariantIds } from "@/src/providers/dedupe-variant-ids";
import type { ArchitectureVariant } from "@/src/types";

const base = (id: string): ArchitectureVariant => ({
  id,
  provider: "aws",
  name: id,
  strategy: "balanced",
  summary: "x",
  components: [
    {
      id: "c1",
      logicalComponentId: "api",
      serviceId: "aws-lambda",
      serviceName: "Lambda",
      purpose: "API",
      configuration: {},
      rationale: "x",
      limitations: [],
    },
  ],
  assumptions: [],
  missingServicesOrPrices: [],
});

describe("dedupeVariantIds", () => {
  it("suffixes duplicate ids", () => {
    const out = dedupeVariantIds([base("aws-balanced-1"), base("aws-balanced-1")]);
    expect(out.map((v) => v.id)).toEqual(["aws-balanced-1", "aws-balanced-1-2"]);
  });
});