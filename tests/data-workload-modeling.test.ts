import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { applyRevisionPlan, planRevisionsForVariant, verifyFindingAfterRevision } from "@/lib/architecture-revision";
import { buildBudgetFeasibility } from "@/lib/budget-feasibility";
import { findingTopicKey } from "@/lib/dedupe-findings";
import { buildProcessingCapacity } from "@/lib/processing-capacity";
import { volumeCoverageRows } from "@/lib/volume-requirement-coverage";
import { buildWorkloadInterpretation } from "@/lib/workload-interpretation";
import { extractWorkloadProfile, profileQuantity, profileValue } from "@/lib/workload-quantities";
import { reconcileRequirementsWithBrief } from "@/lib/workload-reconcile";
import { buildModelingReviewFindings } from "@/src/agents/modeling-review-findings";
import { buildReliabilityReviewFindings } from "@/src/agents/reliability-review-findings";
import { buildDataWorkloadContext } from "@/src/pricing/data-workload";
import { estimateVariantCost } from "@/src/pricing/estimate-for-variant";
import { findPricing } from "@/src/pricing/load-pricing";
import { isBatchDataWorkload } from "@/src/providers/data-pipeline-templates";
import { buildFallbackVariants } from "@/src/providers/fallback-variant";
import type { LogicalArchitecture, RequirementsModel } from "@/src/types";

const DATA_BRIEF =
  "We are building a data analytics platform for reporting and business intelligence. We receive about 200 GB of data daily from various external sources (partner APIs and file drops). A daily processing pipeline must collect, clean, validate and transform the data and must complete within 4 hours. Raw data must be retained for 2 years and processed data for 1 year. Failed records are stored separately for investigation. We have 20 analysts and 5 dashboard users; during peak hours 5 to 8 analysts query concurrently. A team of 3 data engineers will operate the platform. Monthly budget is $1,500.";
const SAAS_BRIEF =
  "A small B2B SaaS web app for appointment scheduling: 300 registered users, about 30 daily active users, sign-in, a Postgres database, email reminders and a simple admin dashboard. Monthly budget $100.";
const LEADGEN_BRIEF =
  "Lead generation platform: we collect 20,000 leads per month from web forms, enrich each lead via 3 third-party APIs (enrichment, email verification, phone verification) and push qualified leads to our CRM nightly. Budget $300/month.";
const ECOM_BRIEF =
  "E-commerce store with 50,000 monthly active users and 2,000 orders per day; traffic spikes 10x during Black Friday sales. Product images stored in object storage. Budget $800 per month.";

function llmRequirements(overrides: Partial<RequirementsModel> = {}): RequirementsModel {
  return {
    projectType: "platform",
    projectSummary: "summary",
    expectedUsers: {},
    requirements: {
      frontend: true,
      apiBackend: true,
      relationalDatabase: false,
      objectStorage: false,
      authentication: true,
      paymentProcessing: false,
      backgroundJobs: false,
      notifications: false,
      caching: false,
      analytics: false,
    },
    workload: { trafficPattern: "steady", dataSensitivity: "medium" },
    constraints: { providers: ["aws", "azure"], preferredRegions: [], complianceRequirements: [], operationalComplexity: "medium" },
    assumptions: [],
    unknowns: [],
    clarificationQuestions: [],
    ...overrides,
  };
}

/** Mimics the faulty LLM output observed for the data brief (daily ÷ 30, invented work units, summed roles as MAU). */
function faultyDataRequirements(): RequirementsModel {
  return llmRequirements({
    expectedUsers: { monthlyActiveUsers: 25, peakConcurrentUsers: 8 },
    requirements: {
      frontend: true,
      apiBackend: false,
      relationalDatabase: false,
      objectStorage: true,
      authentication: true,
      paymentProcessing: false,
      backgroundJobs: true,
      notifications: false,
      caching: false,
      analytics: true,
      batchDataProcessing: true,
      scheduledJobs: true,
    },
    unknowns: ["Daily data volume"],
    clarificationQuestions: ["What is the daily data volume?", "What file formats do partners send?"],
    workloadMetrics: { dailyDataVolumeGb: 6.67, monthlyWorkUnits: 6000, monthlyJobRuns: 30, statedInDescription: true },
  });
}

const DATA_LOGICAL = {
  summary: "pipeline",
  components: [
    { id: "ingest", name: "Ingestion", responsibility: "collect from partner APIs", category: "compute", dependsOn: [] },
    { id: "lake", name: "Data lake", responsibility: "raw and processed storage", category: "storage", dependsOn: [] },
    { id: "transform", name: "Transform", responsibility: "clean validate transform", category: "compute", dependsOn: [] },
    { id: "reporting", name: "Reporting", responsibility: "analytics and dashboards", category: "database", dependsOn: [] },
  ],
  flows: [],
} as unknown as LogicalArchitecture;

function reconciledData(): RequirementsModel {
  const r = reconcileRequirementsWithBrief(faultyDataRequirements(), DATA_BRIEF);
  return { ...r.requirements, workloadInterpretation: buildWorkloadInterpretation(r.requirements, r.corrections) };
}

describe("workload extraction keeps units and time basis", () => {
  it("200 GB/day stays daily; monthly/yearly/retention are derived, not divided", () => {
    const p = extractWorkloadProfile(DATA_BRIEF);
    expect(profileValue(p, "dataIngestDaily")).toBe(200);
    expect(profileQuantity(p, "dataIngestDaily")?.basis).toBe("stated");
    expect(profileValue(p, "dataIngestMonthly")).toBe(6000);
    expect(profileQuantity(p, "dataIngestMonthly")?.basis).toBe("derived");
    expect(profileValue(p, "dataIngestYearly")).toBe(73000);
    expect(profileValue(p, "rawRetentionDays")).toBe(730);
    expect(profileValue(p, "processedRetentionDays")).toBe(365);
    expect(profileValue(p, "rawStoredAtRetentionGb")).toBe(146000);
    expect(profileValue(p, "processingWindowHours")).toBe(4);
    expect(profileValue(p, "runsPerDay")).toBe(1);
    expect(profileValue(p, "analysts")).toBe(20);
    expect(profileValue(p, "dashboardUsers")).toBe(5);
    expect(profileValue(p, "dataEngineers")).toBe(3);
    const peak = profileQuantity(p, "peakConcurrentQueryUsers");
    expect([peak?.min, peak?.max]).toEqual([5, 8]);
    expect(profileValue(p, "monthlyBudgetUsd")).toBe(1500);
    expect(p.quantities.some((q) => q.value !== undefined && Math.abs(q.value - 6.67) < 0.01)).toBe(false);
  });

  it("processed retention volume is an assumed range, not a stated fact", () => {
    const processed = profileQuantity(extractWorkloadProfile(DATA_BRIEF), "processedStoredAtRetentionGb");
    expect(processed?.basis).toBe("assumed");
    expect(processed?.min).toBeLessThan(processed?.max ?? 0);
  });

  it("small SaaS: registered and daily users only, no data volume, no invented MAU", () => {
    const p = extractWorkloadProfile(SAAS_BRIEF);
    expect(profileValue(p, "registeredUsers")).toBe(300);
    expect(profileValue(p, "dailyActiveUsers")).toBe(30);
    expect(profileValue(p, "monthlyActiveUsers")).toBeUndefined();
    expect(profileValue(p, "dataIngestDaily")).toBeUndefined();
    expect(profileValue(p, "monthlyBudgetUsd")).toBe(100);
  });

  it("lead-gen: stated per-month count kept as-is", () => {
    const p = extractWorkloadProfile(LEADGEN_BRIEF);
    expect(profileValue(p, "leadsPerMonth")).toBe(20000);
    expect(profileValue(p, "monthlyBudgetUsd")).toBe(300);
  });

  it("e-commerce: daily orders derive monthly; spike ratio kept as a peak, not an average", () => {
    const p = extractWorkloadProfile(ECOM_BRIEF);
    expect(profileValue(p, "ordersPerDay")).toBe(2000);
    expect(profileValue(p, "ordersPerMonth")).toBe(60000);
    expect(profileQuantity(p, "ordersPerMonth")?.basis).toBe("derived");
    expect(profileValue(p, "monthlyActiveUsers")).toBe(50000);
    expect(profileValue(p, "peakToAverageRatio")).toBe(10);
  });
});

describe("reconciliation against the brief", () => {
  it("corrects 6.67 GB/day, removes invented work units and summed-role MAU, drops answered questions", () => {
    const r = reconcileRequirementsWithBrief(faultyDataRequirements(), DATA_BRIEF);
    expect(r.requirements.workloadMetrics?.dailyDataVolumeGb).toBe(200);
    expect(r.requirements.workloadMetrics?.monthlyDataVolumeGb).toBe(6000);
    expect(r.requirements.workloadMetrics?.monthlyWorkUnits).toBeUndefined();
    expect(r.requirements.expectedUsers.monthlyActiveUsers).toBeUndefined();
    expect(r.requirements.expectedUsers.peakConcurrentUsers).toBe(8);
    expect(r.requirements.clarificationQuestions).not.toContain("What is the daily data volume?");
    expect(r.requirements.clarificationQuestions).toContain("What file formats do partners send?");
    expect(r.corrections.length).toBeGreaterThanOrEqual(3);
  });

  it("lead-gen keeps a stated monthly count as work units", () => {
    const r = reconcileRequirementsWithBrief(llmRequirements({ workloadMetrics: { monthlyWorkUnits: 20000 } }), LEADGEN_BRIEF);
    expect(r.requirements.workloadMetrics?.monthlyWorkUnits).toBe(20000);
  });

  it("e-commerce keeps stated MAU", () => {
    const r = reconcileRequirementsWithBrief(llmRequirements({ expectedUsers: { monthlyActiveUsers: 50000 } }), ECOM_BRIEF);
    expect(r.requirements.expectedUsers.monthlyActiveUsers).toBe(50000);
  });

  it("small SaaS is not turned into a data workload", () => {
    const r = reconcileRequirementsWithBrief(llmRequirements({ expectedUsers: { monthlyActiveUsers: 90 } }), SAAS_BRIEF);
    expect(isBatchDataWorkload(r.requirements)).toBe(false);
    expect(buildDataWorkloadContext(r.requirements.workloadProfile)).toBeUndefined();
  });
});

describe("storage and processing models", () => {
  it("raw/processed/failed datasets carry their own retention", () => {
    const data = buildDataWorkloadContext(reconciledData().workloadProfile)!;
    const raw = data.datasets.find((d) => d.kind === "raw")!;
    const processed = data.datasets.find((d) => d.kind === "processed")!;
    expect(raw.retentionDays).toBe(730);
    expect(processed.retentionDays).toBe(365);
    expect(data.datasets.some((d) => d.kind === "failed")).toBe(true);
  });

  it("object storage is priced at steady-state retention with lifecycle tiers and ramp-up figures", () => {
    const req = reconciledData();
    const variant = buildFallbackVariants("aws", DATA_LOGICAL, req)[0]!;
    const cost = estimateVariantCost(variant, req);
    const store = cost.components.find((c) => findPricing("aws", variant.components.find((v) => v.id === c.componentId)!.serviceId)?.usageKind === "object-storage")!;
    const a = store.usageAssumptions;
    expect(Number(a.steadyStateStoredGb)).toBeGreaterThanOrEqual(146000 + 36500);
    expect(Number(a.month1StoredGb)).toBeLessThan(Number(a.month12StoredGb));
    expect(Number(a.month12StoredGb)).toBeLessThan(Number(a.steadyStateStoredGb));
    expect(Number(a.withoutLifecycleUsd)).toBeGreaterThan(Number(a.steadyStateUsd));
  });

  it("4-hour window sizes parallelism; it is not priced as a 4-hour job", () => {
    const cap = buildProcessingCapacity(extractWorkloadProfile(DATA_BRIEF))!;
    expect(cap.windowHours).toBe(4);
    expect(cap.vcpuHoursPerRun.low).toBeLessThan(cap.vcpuHoursPerRun.high);
    expect(cap.minParallelVcpu!.low).toBeLessThanOrEqual(cap.minParallelVcpu!.high);
    // Partner APIs are an external dependency with unknown throughput, so the window must be validated.
    expect(cap.externalApiBound).toBe(true);
    expect(cap.feasibility).toBe("needs_validation");
  });

  it("window with stated transforms and no external dependency is feasible with parallelism", () => {
    const cap = buildProcessingCapacity(
      extractWorkloadProfile("We load 50 GB per day from internal file drops; a daily job must clean and transform it within 2 hours."),
    )!;
    expect(cap.feasibility).toBe("feasible_with_parallelism");
  });

  it("missing window yields unknown feasibility instead of a claim", () => {
    const cap = buildProcessingCapacity(extractWorkloadProfile("We ingest 50 GB per day in a nightly batch."))!;
    expect(cap.windowHours).toBeUndefined();
    expect(cap.feasibility).toBe("unknown_window");
  });
});

describe("architecture selection for batch data workloads", () => {
  const req = reconciledData();
  for (const provider of ["aws", "azure"] as const) {
    const variants = buildFallbackVariants(provider, DATA_LOGICAL, req);

    it(`${provider}: no service fills multiple roles and every choice names an alternative`, () => {
      for (const v of variants) {
        const ids = v.components.map((c) => c.serviceId);
        expect(new Set(ids).size).toBe(ids.length);
        for (const c of v.components) expect(c.alternativeConsidered, `${v.name}/${c.serviceName}`).toBeTruthy();
      }
    });

    it(`${provider}: offers managed ETL and container alternatives; batch is not automatic`, () => {
      const kinds = variants.map((v) => v.components.map((c) => findPricing(provider, c.serviceId)?.usageKind));
      expect(kinds.some((k) => k.includes("etl") || k.includes("spark"))).toBe(true);
      expect(kinds.some((k) => k.includes("batch-containers") || k.includes("containers"))).toBe(true);
      expect(kinds.some((k) => !k.includes("batch-containers") && !k.includes("batch-vm"))).toBe(true);
    });

    it(`${provider}: reporting maps to an analytics engine, not compute`, () => {
      for (const v of variants) {
        for (const c of v.components.filter((x) => x.logicalComponentId === "reporting")) {
          expect(["query-scan", "warehouse", "warehouse-provisioned"]).toContain(findPricing(provider, c.serviceId)?.usageKind);
        }
      }
    });
  }
});

describe("budget feasibility, reviewers and revision verification", () => {
  const req = reconciledData();
  const variants = (["aws", "azure"] as const).flatMap((p) => buildFallbackVariants(p, DATA_LOGICAL, req));

  it("itemises drivers and states status honestly against the stated budget", () => {
    for (const v of variants) {
      const cost = estimateVariantCost(v, req);
      const f = buildBudgetFeasibility(v, cost, req);
      expect(f.budgetUsd).toBe(1500);
      expect(f.drivers.length).toBeGreaterThan(0);
      const expected = cost.totalMonthlyExpectedUsd ?? 0;
      const high = cost.totalMonthlyHighUsd ?? expected;
      expect(f.status).toBe(expected > 1500 ? "exceeds" : high > 1500 ? "at_risk" : "within");
    }
  });

  it("queue finding does not fire for workflow-orchestrated batch pipelines", () => {
    for (const v of variants) {
      expect(buildReliabilityReviewFindings(v, req).some((f) => /durable queue/i.test(f.title))).toBe(false);
    }
  });

  it("modelling findings are fixed only by their own change and re-verified", () => {
    const v = variants[0]!;
    const cost = estimateVariantCost(v, req);
    const findings = buildModelingReviewFindings(v, cost, req);
    const parallel = findings.find((f) => /parallelism/i.test(f.title));
    expect(parallel).toBeDefined();
    const plan = planRevisionsForVariant(v, findings, DATA_LOGICAL, req);
    const applied = applyRevisionPlan(v, plan);
    const after = buildModelingReviewFindings(applied.variant, estimateVariantCost(applied.variant, req), req);
    const own = applied.appliedByFinding[parallel!.title] ?? [];
    expect(own.length).toBeGreaterThan(0);
    expect(verifyFindingAfterRevision({ findingTitle: parallel!.title, topicBefore: findingTopicKey(parallel!), findingsAfter: after, appliedDescriptions: own, skippedReasons: [] })).toBe("addressed");

    const analytics = findings.find((f) => /analytics usage/i.test(f.title));
    if (analytics) {
      expect(plan.actions.some((a) => a.addressingFindingTitle === analytics.title)).toBe(false);
      expect(applied.appliedByFinding[analytics.title]).toBeUndefined();
    }
  });

  it("an unrelated change never verifies a finding", () => {
    expect(
      verifyFindingAfterRevision({ findingTitle: "Queue retry policy missing", topicBefore: "retry", findingsAfter: [], appliedDescriptions: [], skippedReasons: [] }),
    ).toBe("unresolved");
  });

  it("small SaaS gets no modelling findings", () => {
    const r = reconcileRequirementsWithBrief(llmRequirements(), SAAS_BRIEF);
    const logical = { summary: "app", components: [{ id: "web", name: "Web", responsibility: "web app", category: "compute", dependsOn: [] }], flows: [] } as unknown as LogicalArchitecture;
    const v = buildFallbackVariants("aws", logical, r.requirements)[0]!;
    expect(buildModelingReviewFindings(v, estimateVariantCost(v, r.requirements), r.requirements)).toEqual([]);
  });
});

describe("coverage distinguishes present from satisfied", () => {
  it("volume/SLA row is never 'met' from service presence alone", () => {
    const req = reconciledData();
    const v = buildFallbackVariants("aws", DATA_LOGICAL, req)[0]!;
    const rows = volumeCoverageRows(req, v);
    expect(rows.length).toBeGreaterThan(0);
    const sla = rows.find((r) => /window|SLA|GB\/day/i.test(r.requirement));
    expect(sla?.status).not.toBe("met");
    expect(rows.every((r) => !/\/ ?30\b|6\.67/.test(r.explanation))).toBe(true);
  });
});

describe("production logic is benchmark-agnostic", () => {
  const roots = ["lib", "src"].map((d) => join(__dirname, "..", d));
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.tsx?$/.test(name)) files.push(full);
    }
  };
  roots.forEach(walk);

  it("contains no benchmark case names or brief-specific figures", () => {
    const banned = [/data-200gb/i, /small-saas/i, /\b200 ?GB\/day\b/i, /\b146 ?TB\b/i, /\b6\.67\b/, /black friday/i];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const re of banned) expect(re.test(text), `${file} matches ${re}`).toBe(false);
    }
  });
});
