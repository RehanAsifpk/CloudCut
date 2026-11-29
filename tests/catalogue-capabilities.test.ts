import { describe, expect, it } from "vitest";

import { applyRevisionPlan, planRevisionsForVariant } from "@/lib/architecture-revision";
import { buildCoverageGapFindings } from "@/lib/coverage-gap-findings";
import { findingBelongsToVariant } from "@/lib/finding-scope";
import { pickRecommendedVariant } from "@/lib/pick-recommended-variant";
import { buildRequirementsCoverage } from "@/lib/requirement-coverage";
import { inferStrategyArchetype } from "@/lib/variant-strategy-archetype";
import { resolveStatedThroughput } from "@/lib/workload-metrics";
import { buildReliabilityReviewFindings } from "@/src/agents/reliability-review-findings";
import { estimateVariantCost } from "@/src/pricing/estimate-for-variant";
import { deriveComponentUsage } from "@/src/pricing/usage-heuristics";
import { getPricingForProvider, findPricing } from "@/src/pricing/load-pricing";
import { buildFallbackVariants } from "@/src/providers/fallback-variant";
import { getCatalogueForProvider, getServiceById } from "@/src/providers/load-catalogue";
import { resolveByCapabilities, resolveServiceId } from "@/src/providers/resolve-service-id";
import type { ArchitectureVariant, LogicalArchitecture, RequirementsModel } from "@/src/types";

const baseRequirements = (overrides: Partial<RequirementsModel> = {}): RequirementsModel => ({
  projectType: "lead enrichment",
  projectSummary: "Enrich 1,500 leads per month via third-party APIs",
  expectedUsers: {},
  requirements: {
    frontend: false,
    apiBackend: true,
    relationalDatabase: true,
    objectStorage: false,
    authentication: false,
    paymentProcessing: false,
    backgroundJobs: true,
    notifications: false,
    caching: false,
    analytics: false,
  },
  workload: { trafficPattern: "steady", dataSensitivity: "medium" },
  constraints: {
    providers: ["aws", "azure"],
    preferredRegions: [],
    complianceRequirements: [],
    operationalComplexity: "low",
  },
  workloadMetrics: { monthlyWorkUnits: 1500, statedInDescription: true },
  assumptions: [],
  unknowns: [],
  clarificationQuestions: [],
  ...overrides,
});

const component = (
  id: string,
  serviceId: string,
  purpose: string,
  configuration: Record<string, string | number | boolean> = {},
): ArchitectureVariant["components"][number] => ({
  id,
  logicalComponentId: id,
  serviceId,
  serviceName: serviceId,
  purpose,
  configuration,
  rationale: "test",
  limitations: [],
});

const variant = (
  provider: ArchitectureVariant["provider"],
  components: ArchitectureVariant["components"],
  strategy: ArchitectureVariant["strategy"] = "balanced",
): ArchitectureVariant => ({
  id: `${provider}-${strategy}-1`,
  provider,
  name: "Test",
  strategy,
  summary: "Test",
  components,
  assumptions: [],
  missingServicesOrPrices: [],
});

describe("catalogue and pricing integrity", () => {
  for (const provider of ["aws", "azure"] as const) {
    it(`${provider}: every catalogue service has official pricing and every pricing entry is catalogued`, () => {
      const catalogue = getCatalogueForProvider(provider);
      const pricing = getPricingForProvider(provider);
      expect(catalogue.length).toBeGreaterThanOrEqual(40);
      for (const svc of catalogue) {
        expect(findPricing(provider, svc.id), svc.id).toBeDefined();
        expect(svc.capabilities.length, svc.id).toBeGreaterThan(0);
        expect(svc.bestFor && svc.avoidWhen, svc.id).toBeTruthy();
      }
      for (const p of pricing) {
        expect(getServiceById(provider, p.id), p.id).toBeDefined();
        expect(p.sourceLabel).toMatch(/Price List|Retail Prices/);
        for (const m of p.meters) {
          expect(m.skuPriced || (m.tiers?.length ?? 0) > 0, `${p.id}.${m.key}`).toBe(true);
        }
      }
    });
  }

  it("cross-provider equivalents point at real services", () => {
    for (const svc of getCatalogueForProvider("aws")) {
      if (svc.equivalent) expect(getServiceById("azure", svc.equivalent), svc.id).toBeDefined();
    }
    for (const svc of getCatalogueForProvider("azure")) {
      if (svc.equivalent) expect(getServiceById("aws", svc.equivalent), svc.id).toBeDefined();
    }
  });
});

describe("capability-based requirement coverage", () => {
  it("an Azure Functions worker satisfies background jobs without a separate queue", () => {
    const v = variant("azure", [
      component("api", "azure-functions", "HTTP API and timer-triggered enrichment worker"),
      component("db", "azure-postgresql-flex", "Lead store"),
    ]);
    const rows = buildRequirementsCoverage(baseRequirements(), v);
    const bg = rows.find((r) => /background/i.test(r.requirement));
    expect(bg?.status).toBe("met");
  });

  it("a variant without a relational store does not meet the relational requirement", () => {
    const v = variant("aws", [component("api", "aws-lambda", "API"), component("files", "aws-s3", "Files")]);
    const rows = buildRequirementsCoverage(baseRequirements(), v);
    const db = rows.find((r) => /relational/i.test(r.requirement));
    expect(db?.status).not.toBe("met");
  });
});

describe("workload metric interpretation", () => {
  it("never treats sizes, durations or token counts as throughput", () => {
    const req = baseRequirements({
      workloadMetrics: { storedDataGb: 500, avgJobMinutes: 12, avgInputTokens: 800, statedInDescription: true },
    });
    expect(resolveStatedThroughput(req)).toBeUndefined();
  });
});

describe("service id resolution", () => {
  it("matches product names as whole words only", () => {
    expect(resolveServiceId("aws", ["Amazon SQS queue"])).toBe("aws-sqs");
    expect(resolveServiceId("azure", ["Azure Service Bus"])).toBe("azure-service-bus");
    expect(resolveServiceId("aws", ["email verification step"])).toBeNull();
    expect(resolveServiceId("azure", ["file storage for uploads"])).toBeNull();
  });

  it("chooses compute by strategy when resolving by capability", () => {
    const cheap = resolveByCapabilities("aws", ["async-worker"], "cost-conscious");
    const scale = resolveByCapabilities("aws", ["async-worker"], "scalability-focused");
    expect(cheap).toBeTruthy();
    expect(scale).toBeTruthy();
    expect(cheap).not.toBe(scale);
    expect(getServiceById("aws", cheap!)?.costModel).toBe("pay-per-use");
  });

  it("fallback variants use two strategies with different services", () => {
    const logical: LogicalArchitecture = {
      summary: "s",
      components: [
        { id: "api", name: "Lead API", responsibility: "HTTP API for lead submission", category: "compute", dependsOn: [] },
        { id: "worker", name: "Enrichment worker", responsibility: "Background enrichment job processing", category: "compute", dependsOn: [] },
        { id: "db", name: "Lead database", responsibility: "Relational lead records", category: "database", dependsOn: [] },
      ],
      flows: [],
      unresolvedDesignQuestions: [],
    };
    const [a, b] = buildFallbackVariants("azure", logical, baseRequirements());
    expect(a!.strategy).not.toBe(b!.strategy);
    const services = (v: ArchitectureVariant) => v.components.map((c) => c.serviceId).join(",");
    expect(services(a!)).not.toBe(services(b!));
  });
});

describe("deterministic reliability findings", () => {
  it("names the queue when retry/DLQ policy is missing and flags missing alerting", () => {
    const v = variant("aws", [
      component("api", "aws-lambda", "API"),
      component("q", "aws-sqs", "Lead queue"),
      component("w", "aws-ecs-fargate", "Enrichment worker"),
      component("db", "aws-rds-postgres", "Lead store"),
    ]);
    const titles = buildReliabilityReviewFindings(v, baseRequirements()).map((f) => f.title);
    expect(titles.some((t) => t.includes("aws-sqs"))).toBe(true);
    expect(titles.some((t) => /alerting/i.test(t))).toBe(true);
  });

  it("flags single-zone databases only against a 99.9%+ availability target", () => {
    const v = variant("aws", [component("api", "aws-lambda", "API"), component("db", "aws-rds-postgres", "Store")]);
    const strict = baseRequirements({ workload: { trafficPattern: "steady", dataSensitivity: "medium", availabilityTarget: "99.95%" } });
    expect(buildReliabilityReviewFindings(v, strict).some((f) => /availability target/i.test(f.title))).toBe(true);
    expect(buildReliabilityReviewFindings(v, baseRequirements()).some((f) => /availability target/i.test(f.title))).toBe(false);
  });
});

describe("architecture revision", () => {
  const logical: LogicalArchitecture = { summary: "s", components: [], flows: [], unresolvedDesignQuestions: [] };

  it("enables multi-AZ for an availability finding and the estimate reflects it", () => {
    const req = baseRequirements({ workload: { trafficPattern: "steady", dataSensitivity: "medium", availabilityTarget: "99.95%" } });
    const v = variant("aws", [component("api", "aws-lambda", "API"), component("db", "aws-rds-postgres", "Store", { sku: "db.t4g.micro" })]);
    const findings = buildReliabilityReviewFindings(v, req);
    const plan = planRevisionsForVariant(v, findings, logical, req);
    const applied = applyRevisionPlan(v, plan);
    const db = applied.variant.components.find((c) => c.id === "db")!;
    expect(db.configuration.multiAz).toBe(true);
    const before = estimateVariantCost(v, req).totalMonthlyExpectedUsd!;
    const after = estimateVariantCost(applied.variant, req).totalMonthlyExpectedUsd!;
    expect(after).toBeGreaterThan(before);
    expect(buildReliabilityReviewFindings(applied.variant, req).some((f) => /availability target/i.test(f.title))).toBe(false);
  });

  it("downsizes the SKU named in a budget finding", () => {
    const req = baseRequirements({ constraints: { ...baseRequirements().constraints, monthlyBudgetUsd: 50 } });
    const v = variant(
      "azure",
      [component("web", "azure-app-service", "API", { sku: "P1v3" }), component("db", "azure-postgresql-flex", "Store")],
      "scalability-focused",
    );
    const plan = planRevisionsForVariant(
      v,
      [
        {
          reviewer: "cost",
          severity: "high",
          title: "Indicative cost exceeds stated budget",
          description: "over budget",
          affectedComponentIds: ["web"],
          evidenceOrReasoning: "x",
          recommendation: "x",
          blocksRecommendation: true,
        },
      ],
      logical,
      req,
    );
    const applied = applyRevisionPlan(v, plan);
    expect(applied.variant.components.find((c) => c.id === "web")!.configuration.sku).not.toBe("P1v3");
    expect(estimateVariantCost(applied.variant, req).totalMonthlyExpectedUsd!).toBeLessThan(
      estimateVariantCost(v, req).totalMonthlyExpectedUsd!,
    );
  });
});

describe("finding scope and winner selection", () => {
  const finding = (title: string): Parameters<typeof findingBelongsToVariant>[0] => ({
    reviewer: "performance",
    severity: "medium",
    title,
    description: title,
    affectedComponentIds: [],
    evidenceOrReasoning: "",
    recommendation: "",
    blocksRecommendation: false,
  });

  it("rejects findings about services the variant does not use", () => {
    const aws = variant("aws", [component("api", "aws-lambda", "API"), component("q", "aws-sqs", "Queue")]);
    expect(findingBelongsToVariant(finding("Cold Start Latency in Azure Functions"), aws)).toBe(false);
    expect(findingBelongsToVariant(finding("Always-On Billing for Azure App Service"), aws)).toBe(false);
    expect(findingBelongsToVariant(finding("AWS Lambda cold starts on first request"), aws)).toBe(true);
    expect(findingBelongsToVariant(finding("Retry policy not defined on Amazon SQS"), aws)).toBe(true);
    expect(findingBelongsToVariant(finding("Third-party API rate limits unknown"), aws)).toBe(true);
  });

  it("does not recommend a variant that misses required capabilities", () => {
    const req = baseRequirements();
    const covered = variant("aws", [
      component("api", "aws-lambda", "API and queue-triggered worker"),
      component("q", "aws-sqs", "Queue"),
      component("db", "aws-rds-postgres", "Store", { sku: "db.t4g.micro" }),
    ]);
    const missingDb = { ...variant("azure", [component("api", "azure-functions", "API")]), id: "azure-x" };
    const pick = pickRecommendedVariant({
      variants: [missingDb, covered],
      costs: [estimateVariantCost(missingDb, req), estimateVariantCost(covered, req)],
      findingsByVariant: {},
      requirements: req,
    });
    expect(pick.variantId).toBe(covered.id);
  });
});

describe("missing required capabilities", () => {
  it("flags a missing capability and the revision adds a matching service", () => {
    const req = baseRequirements({
      requirements: { ...baseRequirements().requirements, objectStorage: true, authentication: true },
    });
    const v = variant("aws", [component("api", "aws-lambda", "API"), component("db", "aws-rds-postgres", "Store")], "cost-conscious");
    const gaps = buildCoverageGapFindings(v, req);
    expect(gaps.map((g) => g.title)).toEqual(
      expect.arrayContaining([expect.stringContaining("Object / file storage"), expect.stringContaining("Authentication")]),
    );
    const applied = applyRevisionPlan(v, planRevisionsForVariant(v, gaps, { summary: "s", components: [], flows: [], unresolvedDesignQuestions: [] }, req));
    const ids = applied.variant.components.map((c) => c.serviceId);
    expect(ids).toEqual(expect.arrayContaining(["aws-s3", "aws-cognito"]));
    expect(buildCoverageGapFindings(applied.variant, req)).toHaveLength(0);
  });

  it("charges App Runner memory for the full month even when mostly idle", () => {
    const v = variant("aws", [component("w", "aws-app-runner", "Enrichment worker")], "cost-conscious");
    const usage = deriveComponentUsage(v, "aws-app-runner", baseRequirements());
    const memGb = Number(usage.usageAssumptions.memoryGbPerTask);
    expect(usage.usage.dimensions.memoryGbHours).toBeGreaterThanOrEqual(730 * memGb);
    expect(usage.usage.dimensions.vcpuHours!).toBeLessThan(730);
  });
});

describe("strategy archetype", () => {
  it("derives archetype from capabilities, not service-id substrings", () => {
    const queued = variant("azure", [
      component("q", "azure-service-bus", "Queue"),
      component("w", "azure-functions", "Queue-triggered worker"),
    ]);
    expect(inferStrategyArchetype(queued)).toBe("queue-resilient");
    const lean = variant("aws", [component("api", "aws-lambda", "API"), component("db", "aws-dynamodb", "Store")], "cost-conscious");
    expect(inferStrategyArchetype(lean)).toBe("minimal-cost");
  });
});
