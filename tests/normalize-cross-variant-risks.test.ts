import { describe, expect, it } from "vitest";

import {
  buildCrossVariantRisks,
  normalizeCrossVariantRiskInput,
} from "@/lib/normalize-cross-variant-risks";
import type { ArchitectureVariant, ReviewFinding } from "@/src/types";

describe("normalizeCrossVariantRiskInput", () => {
  it("rejects object-object strings", () => {
    expect(
      normalizeCrossVariantRiskInput("[object Object],[object Object]"),
    ).toBeNull();
  });

  it("parses structured objects", () => {
    const risk = normalizeCrossVariantRiskInput({
      title: "Database availability dependency",
      severity: "medium",
      description: "All variants use RDS.",
      affectedVariants: ["aws-1"],
      recommendation: "Configure backups.",
    });
    expect(risk?.title).toBe("Database availability dependency");
    expect(risk?.affectedVariants).toEqual(["aws-1"]);
  });
});

describe("buildCrossVariantRisks", () => {
  it("detects shared database across variants", () => {
    const mk = (id: string): ArchitectureVariant => ({
      id,
      provider: "aws",
      name: id,
      strategy: "balanced",
      summary: "s",
      components: [
        {
          id: "c1",
          logicalComponentId: "db",
          serviceId: "aws-rds",
          serviceName: "RDS",
          purpose: "db",
          configuration: {},
          rationale: "x",
          limitations: [],
        },
      ],
      assumptions: [],
      missingServicesOrPrices: [],
    });
    const risks = buildCrossVariantRisks({
      variants: [mk("aws-a"), mk("aws-b")],
      findingsByVariant: {},
      composerRisks: ["[object Object],[object Object]"],
    });
    expect(
      risks.some((r) => r.title.includes("relational database")),
    ).toBe(true);
    expect(risks.every((r) => !r.description.includes("[object Object]"))).toBe(
      true,
    );
  });

  it("surfaces findings repeated across variants", () => {
    const finding: ReviewFinding = {
      reviewer: "performance",
      severity: "medium",
      title: "Potential Latency in API Responses",
      description: "API path may slow under load.",
      affectedComponentIds: ["c1"],
      evidenceOrReasoning: "No latency target stated.",
      recommendation: "Load test API path.",
      blocksRecommendation: false,
    };
    const variant = (id: string): ArchitectureVariant => ({
      id,
      provider: "aws",
      name: id,
      strategy: "balanced",
      summary: "s",
      components: [],
      assumptions: [],
      missingServicesOrPrices: [],
    });
    const risks = buildCrossVariantRisks({
      variants: [variant("v1"), variant("v2")],
      findingsByVariant: {
        v1: [finding],
        v2: [{ ...finding }],
      },
    });
    expect(risks.some((r) => r.title.includes("Latency"))).toBe(true);
    expect(risks[0]?.affectedVariants.length).toBeGreaterThanOrEqual(2);
  });
});