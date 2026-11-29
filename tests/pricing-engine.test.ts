import { describe, expect, it } from "vitest";

import { calculateMonthlyCost, selectSku, sumTotals, tieredCost } from "@/src/pricing/engine";
import { findPricing } from "@/src/pricing/load-pricing";
import { estimateVariantCost } from "@/src/pricing/estimate-for-variant";
import type { ArchitectureVariant, RequirementsModel } from "@/src/types";

const minimalRequirements: RequirementsModel = {
  projectType: "web application",
  projectSummary: "Managed services platform",
  expectedUsers: { monthlyActiveUsers: 10_000 },
  requirements: {
    frontend: true,
    apiBackend: true,
    relationalDatabase: true,
    objectStorage: true,
    authentication: true,
    paymentProcessing: true,
    backgroundJobs: true,
    notifications: true,
    caching: true,
    analytics: false,
  },
  workload: { trafficPattern: "bursty", dataSensitivity: "medium" },
  constraints: {
    providers: ["aws"],
    monthlyBudgetUsd: 300,
    preferredRegions: ["us-east-1"],
    complianceRequirements: [],
    operationalComplexity: "medium",
  },
  assumptions: [],
  unknowns: [],
  clarificationQuestions: [],
};

const sampleVariant: ArchitectureVariant = {
  id: "aws-balanced-1",
  provider: "aws",
  name: "Balanced AWS",
  strategy: "balanced",
  summary: "Managed services",
  components: [
    {
      id: "c1",
      logicalComponentId: "api",
      serviceId: "aws-ecs-fargate",
      serviceName: "Amazon ECS on Fargate",
      purpose: "API",
      configuration: { cpu: 1 },
      rationale: "Managed containers",
      limitations: [],
    },
    {
      id: "c2",
      logicalComponentId: "db",
      serviceId: "aws-rds-postgres",
      serviceName: "Amazon RDS for PostgreSQL",
      purpose: "Orders DB",
      configuration: {},
      rationale: "Transactional store",
      limitations: [],
    },
  ],
  assumptions: [],
  missingServicesOrPrices: [],
};

describe("pricing engine", () => {
  it("prices Fargate vCPU and memory meters separately (official us-east-1 rates)", () => {
    const pricing = findPricing("aws", "aws-ecs-fargate", "us-east-1");
    expect(pricing).toBeDefined();
    const result = calculateMonthlyCost(pricing!, {
      dimensions: { vcpuHours: 730, memoryGbHours: 1460 },
    });
    // 730 vCPU-h × $0.04048 + 1,460 GB-h × $0.004445
    expect(result.monthlyExpectedUsd).toBeCloseTo(730 * 0.04048 + 1460 * 0.004445, 2);
    expect(result.monthlyLowUsd).toBeLessThan(result.monthlyExpectedUsd!);
    expect(result.meterLines.map((l) => l.key)).toEqual(expect.arrayContaining(["vcpu", "memory"]));
  });

  it("applies Lambda free tier before charging requests and GB-seconds", () => {
    const pricing = findPricing("aws", "aws-lambda")!;
    const inFree = calculateMonthlyCost(pricing, { dimensions: { requests: 900_000, gbSeconds: 300_000 } });
    expect(inFree.monthlyExpectedUsd).toBe(0);
    const over = calculateMonthlyCost(pricing, { dimensions: { requests: 3_000_000, gbSeconds: 400_000 } });
    // (3M − 1M free) × $0.20/M
    expect(over.monthlyExpectedUsd).toBeCloseTo(0.4, 4);
  });

  it("uses graduated SQS tiers after the 1M free requests", () => {
    const pricing = findPricing("aws", "aws-sqs")!;
    const meter = pricing.meters.find((m) => m.dimension === "requests")!;
    // quantities are in priced units (millions of requests)
    expect(tieredCost(meter, 1)).toBe(0);
    expect(tieredCost(meter, 11)).toBeCloseTo(4, 4);
    const viaEngine = calculateMonthlyCost(pricing, { dimensions: { requests: 11_000_000 } });
    expect(viaEngine.monthlyExpectedUsd).toBeCloseTo(4, 4);
  });

  it("charges RDS by instance SKU plus gp3 storage, not a storage-only rate", () => {
    const pricing = findPricing("aws", "aws-rds-postgres")!;
    const result = calculateMonthlyCost(
      pricing,
      { dimensions: { instanceHours: 730, storageGb: 20 }, sku: "db.t4g.micro" },
      "high",
    );
    expect(result.sku?.name).toBe("db.t4g.micro");
    expect(result.monthlyExpectedUsd).toBeCloseTo(730 * 0.016 + 20 * 0.115, 2);
  });

  it("includes fixed base fees (Azure Service Bus Standard, Front Door)", () => {
    const sb = calculateMonthlyCost(findPricing("azure", "azure-service-bus")!, { dimensions: { monthlyUnits: 1, requests: 1_000_000 } });
    expect(sb.monthlyExpectedUsd).toBeCloseTo(10, 2);
    const fd = calculateMonthlyCost(findPricing("azure", "azure-front-door")!, { dimensions: { monthlyUnits: 1 } });
    expect(fd.monthlyExpectedUsd).toBeCloseTo(35, 2);
  });

  it("selects SKUs by strategy when none is requested", () => {
    const pricing = findPricing("azure", "azure-app-service")!;
    const cheap = selectSku(pricing, "cost-conscious");
    const big = selectSku(pricing, "scalability-focused");
    expect(cheap && big).toBeTruthy();
    expect(cheap!.hourlyUsd).toBeLessThan(big!.hourlyUsd);
  });

  it("marks missing price as incomplete in variant estimate", () => {
    const variant: ArchitectureVariant = {
      ...sampleVariant,
      components: [
        {
          ...sampleVariant.components[0],
          serviceId: "aws-nonexistent-service",
        },
      ],
    };
    const estimate = estimateVariantCost(variant, minimalRequirements);
    expect(estimate.estimateQuality).toBe("incomplete");
    expect(estimate.warnings.length).toBeGreaterThan(0);
  });

  it("sums line items", () => {
    const total = sumTotals([
      { monthlyExpectedUsd: 100, monthlyLowUsd: 90, monthlyHighUsd: 110, incomplete: false },
      { monthlyExpectedUsd: 50, monthlyLowUsd: 45, monthlyHighUsd: 55, incomplete: false },
    ]);
    expect(total.totalMonthlyExpectedUsd).toBe(150);
  });
});