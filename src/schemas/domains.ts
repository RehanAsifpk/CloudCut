import { z } from "zod";

export const providerSchema = z.enum(["aws", "azure"]);

export const requirementsModelSchema = z.object({
  projectType: z.string().min(1),
  projectSummary: z.string().min(1),
  expectedUsers: z.object({
    monthlyActiveUsers: z.number().nonnegative().optional(),
    dailyActiveUsers: z.number().nonnegative().optional(),
    peakConcurrentUsers: z.number().nonnegative().optional(),
  }),
  requirements: z.object({
    frontend: z.boolean(),
    apiBackend: z.boolean(),
    relationalDatabase: z.boolean(),
    objectStorage: z.boolean(),
    authentication: z.boolean(),
    paymentProcessing: z.boolean(),
    backgroundJobs: z.boolean(),
    notifications: z.boolean(),
    caching: z.boolean(),
    analytics: z.boolean(),
    scheduledJobs: z.boolean().optional(),
    workflowOrchestration: z.boolean().optional(),
    realtime: z.boolean().optional(),
    streamingIngestion: z.boolean().optional(),
    batchDataProcessing: z.boolean().optional(),
    search: z.boolean().optional(),
    aiMl: z.boolean().optional(),
    fileProcessing: z.boolean().optional(),
  }),
  workload: z.object({
    trafficPattern: z.enum(["steady", "bursty", "seasonal", "unknown"]),
    dataSensitivity: z.enum(["low", "medium", "high", "unknown"]),
    availabilityTarget: z.string().optional(),
    latencyTargetMs: z.number().positive().optional(),
  }),
  constraints: z.object({
    providers: z.array(providerSchema).min(1),
    monthlyBudgetUsd: z.number().nonnegative().optional(),
    preferredRegions: z.array(z.string()),
    complianceRequirements: z.array(z.string()),
    dataResidency: z.string().optional(),
    operationalComplexity: z.enum(["low", "medium", "high", "unknown"]),
  }),
  assumptions: z.array(z.string()),
  unknowns: z.array(z.string()),
  clarificationQuestions: z.array(z.string()).max(3),
  businessPurpose: z.string().optional(),
  userRoles: z.array(z.string()).optional(),
  geographicDistribution: z.string().optional(),
  integrations: z.array(z.string()).optional(),
  explicitRequirements: z.array(z.string()).optional(),
  inferredRequirements: z.array(z.string()).optional(),
  processingPatterns: z.array(z.string()).optional(),
  workloadMetrics: z
    .object({
      monthlyJobRuns: z.number().nonnegative().optional(),
      monthlyWorkUnits: z.number().nonnegative().optional(),
      estimatedApiCallsPerMonth: z.number().nonnegative().optional(),
      statedInDescription: z.boolean().optional(),
    })
    .catchall(z.union([z.number(), z.boolean()]))
    .optional(),
  workloadInterpretation: z
    .object({
      explicitMetrics: z.record(z.string(), z.number().optional()),
      derivedMetrics: z.record(z.string(), z.number().optional()),
      assumptions: z.array(z.string()),
      unknowns: z.array(z.string()),
      notes: z.array(z.string()),
      quantities: z.array(z.string()).optional(),
      corrections: z.array(z.string()).optional(),
    })
    .optional(),
  /** Deterministic quantities extracted from the brief; never produced by the LLM. */
  workloadProfile: z
    .object({
      quantities: z.array(
        z.object({
          key: z.string(),
          label: z.string(),
          value: z.number().optional(),
          min: z.number().optional(),
          max: z.number().optional(),
          unit: z.string(),
          per: z.enum(["hour", "day", "week", "month", "year", "run", "total"]).optional(),
          basis: z.enum(["stated", "derived", "assumed", "unknown"]),
          formula: z.string().optional(),
          source: z.string().optional(),
        }),
      ),
      unknowns: z.array(z.string()),
      notes: z.array(z.string()),
    })
    .optional(),
});

export const logicalArchitectureSchema = z.object({
  summary: z.string().min(1),
  components: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      responsibility: z.string().min(1),
      category: z.enum([
        "frontend",
        "compute",
        "database",
        "storage",
        "network",
        "messaging",
        "identity",
        "observability",
        "external",
      ]),
      dependsOn: z.array(z.string()),
      dataHandled: z.string().optional(),
      scalingNeeds: z.string().optional(),
      capabilityNeeds: z.array(z.string()).optional(),
    }),
  ),
  flows: z.array(
    z.object({
      from: z.string().min(1),
      to: z.string().min(1),
      description: z.string().min(1),
    }),
  ),
  unresolvedDesignQuestions: z.array(z.string()),
});

export const architectureVariantSchema = z.object({
  id: z.string().min(1),
  provider: providerSchema,
  name: z.string().min(1),
  strategy: z.enum([
    "balanced",
    "cost-conscious",
    "serverless",
    "scalability-focused",
  ]),
  summary: z.string().min(1),
  dataFlowNarrative: z.string().optional(),
  components: z.array(
    z.object({
      id: z.string().min(1),
      logicalComponentId: z.string().min(1),
      serviceId: z.string().min(1),
      serviceName: z.string().min(1),
      purpose: z.string().min(1),
      configuration: z.record(
        z.string(),
        z.union([z.string(), z.number(), z.boolean()]),
      ),
      rationale: z.string().min(1),
      limitations: z.array(z.string()),
      /** "<service> — rejected because <reason>" */
      alternativeConsidered: z.string().optional(),
    }),
  ),
  assumptions: z.array(z.string()),
  missingServicesOrPrices: z.array(z.string()),
});

export const costEstimateSchema = z.object({
  variantId: z.string().min(1),
  currency: z.literal("USD"),
  region: z.string().min(1),
  pricingSnapshotDate: z.string().min(1),
  estimateQuality: z.enum(["illustrative", "indicative", "incomplete"]),
  components: z.array(
    z.object({
      componentId: z.string().min(1),
      serviceName: z.string().min(1),
      usageAssumptions: z.record(
        z.string(),
        z.union([z.number(), z.string(), z.null()]),
      ),
      formulaDescription: z.string().min(1),
      monthlyLowUsd: z.number().nonnegative().optional(),
      monthlyExpectedUsd: z.number().nonnegative().optional(),
      monthlyHighUsd: z.number().nonnegative().optional(),
      pricingSourceLabel: z.string().min(1),
      estimateConfidence: z.enum(["high", "medium", "low"]).optional(),
      warnings: z.array(z.string()).optional(),
    }),
  ),
  totalMonthlyLowUsd: z.number().nonnegative().optional(),
  totalMonthlyExpectedUsd: z.number().nonnegative().optional(),
  totalMonthlyHighUsd: z.number().nonnegative().optional(),
  exclusions: z.array(z.string()),
  warnings: z.array(z.string()),
});

export const crossVariantRiskSchema = z.object({
  title: z.string().min(1),
  severity: z.enum(["info", "low", "medium", "high", "critical"]),
  description: z.string().min(1),
  affectedVariants: z.array(z.string()),
  recommendation: z.string().min(1),
  affectedComponentIds: z.array(z.string()).optional(),
  sources: z.array(z.string()).optional(),
});

export const reviewFindingSchema = z.object({
  reviewer: z.enum([
    "performance",
    "security_reliability",
    "reliability",
    "cost",
    "critic",
  ]),
  severity: z.enum(["info", "low", "medium", "high", "critical"]),
  title: z.string().min(1),
  description: z.string().min(1),
  affectedComponentIds: z.array(z.string()),
  evidenceOrReasoning: z.string().min(1),
  recommendation: z.string().min(1),
  blocksRecommendation: z.boolean(),
});

export const finalArchitectureReportSchema = z.object({
  sessionId: z.string().uuid(),
  generatedAt: z.string().datetime(),
  projectSummary: z.string().min(1),
  requirements: requirementsModelSchema,
  recommendedVariantId: z.string().min(1),
  recommendationRationale: z.string().min(1),
  variants: z.array(
    z.object({
      architecture: architectureVariantSchema,
      cost: costEstimateSchema,
      findings: z.array(reviewFindingSchema),
      requirementsCoverage: z.array(
        z.object({
          requirement: z.string().min(1),
          status: z.enum(["met", "partially_met", "not_met", "unknown"]),
          explanation: z.string().min(1),
        }),
      ),
      scorecard: z.object({
        cost: z.number().min(0).max(100),
        performance: z.number().min(0).max(100),
        reliability: z.number().min(0).max(100),
        security: z.number().min(0).max(100),
        operationalSimplicity: z.number().min(0).max(100),
        overall: z.number().min(0).max(100),
        explanation: z.string().min(1),
        weights: z.record(z.string(), z.number()).optional(),
        weightedBreakdown: z.record(z.string(), z.number()).optional(),
      }),
    }),
  ),
  logicalArchitecture: logicalArchitectureSchema.optional(),
  executiveSummary: z.string().optional(),
  scoringWeights: z.record(z.string(), z.number()).optional(),
  revisionLog: z
    .array(
      z.object({
        round: z.number().int().positive(),
        summary: z.string().min(1),
        changes: z.array(z.string()),
        addressingFindings: z.array(z.string()),
        tradeoffs: z.array(z.string()).optional(),
        variantIds: z.array(z.string()).optional(),
        verification: z.string().optional(),
      }),
    )
    .optional(),
  architectureRevisionEntries: z
    .array(
      z.object({
        round: z.number().int().positive(),
        variantId: z.string().min(1),
        findingTitle: z.string().min(1),
        status: z.enum(["addressed", "partial", "unresolved", "skipped"]),
        changesApplied: z.array(z.string()),
        verification: z.string().min(1),
      }),
    )
    .optional(),
  revisionSummary: z
    .object({
      roundsExecuted: z.number().int().nonnegative(),
      findingsAddressed: z.number().int().nonnegative(),
      findingsPartiallyAddressed: z.number().int().nonnegative(),
      findingsUnresolved: z.number().int().nonnegative(),
    })
    .optional(),
  crossVariantRisks: z.array(crossVariantRiskSchema),
  assumptions: z.array(z.string()),
  unresolvedQuestions: z.array(z.string()),
  implementationRoadmap: z.array(
    z.object({
      phase: z.string().min(1),
      tasks: z.array(z.string().min(1)),
    }),
  ),
  disclaimer: z.string().min(1),
  pricingAssumptions: z.array(z.string()).optional(),
  dataWorkloadAnalysis: z
    .object({
      workloadModel: z.array(z.string()),
      storageModel: z.array(z.string()),
      processingCapacity: z.array(z.string()),
      analyticsModel: z.array(z.string()),
    })
    .optional(),
  budgetFeasibility: z
    .array(
      z.object({
        variantId: z.string(),
        budgetUsd: z.number().optional(),
        expectedUsd: z.number().optional(),
        lowUsd: z.number().optional(),
        highUsd: z.number().optional(),
        status: z.enum(["within", "at_risk", "exceeds", "unknown"]),
        statement: z.string(),
        breakdown: z.array(z.object({ category: z.string(), usd: z.number() })),
        drivers: z.array(z.object({ serviceName: z.string(), usd: z.number(), sharePct: z.number(), assumption: z.string() })),
        reductions: z.array(z.object({ option: z.string(), estimatedSavingsUsd: z.number().optional(), tradeoff: z.string() })),
        notes: z.array(z.string()),
      }),
    )
    .optional(),
  providerComparison: z
    .object({
      summary: z.string(),
      rows: z.array(z.object({ dimension: z.string(), aws: z.string(), azure: z.string(), edge: z.enum(["aws", "azure", "even"]) })),
    })
    .optional(),
});

export const cloudCutEventTypeSchema = z.enum([
  "session_started",
  "agent_started",
  "agent_message",
  "tool_call",
  "agent_finding",
  "agent_handoff",
  "agent_completed",
  "requirements_completed",
  "clarification_required",
  "variants_generated",
  "cost_estimates_completed",
  "reviews_completed",
  "critic_feedback",
  "revision_started",
  "final_report_ready",
  "agent_failed",
  "session_failed",
  "session_completed",
]);

export const cloudCutEventSchema = z.object({
  eventId: z.string().min(1),
  sessionId: z.string().min(1),
  sequence: z.number().int().nonnegative(),
  timestamp: z.string().datetime(),
  type: cloudCutEventTypeSchema,
  agentId: z.string().optional(),
  agentName: z.string().optional(),
  buildingId: z.string().optional(),
  status: z
    .enum(["queued", "working", "completed", "failed", "needs_input"])
    .optional(),
  title: z.string().min(1),
  message: z.string().min(1),
  data: z.record(z.string(), z.unknown()).optional(),
});

export const reviewRequestSchema = z.object({
  projectDescription: z.string().min(10).max(12_000),
  providers: z.array(providerSchema).min(1).max(2),
  constraints: z.object({
    monthlyBudgetUsd: z.number().nonnegative().optional(),
    preferredRegions: z.array(z.string()),
    availabilityTarget: z.string().optional(),
    complianceRequirements: z.array(z.string()),
    peakConcurrentUsers: z.number().nonnegative().optional(),
  }),
  clarificationAnswers: z.record(z.string(), z.string()).optional(),
  skipClarification: z.boolean().optional(),
  sessionId: z.string().uuid().optional(),
});

export const reviewResponseSchema = z.object({
  sessionId: z.string().uuid(),
  status: z.enum([
    "completed",
    "needs_clarification",
    "failed",
    "partial",
  ]),
  events: z.array(cloudCutEventSchema),
  report: finalArchitectureReportSchema.optional(),
  clarificationQuestions: z.array(z.string()).optional(),
  error: z.string().optional(),
  warning: z.string().optional(),
});

export const pricingTierSchema = z.object({
  /** Tier starts after this many priced units per month (0 = first unit). */
  fromUnits: z.number().nonnegative(),
  unitPriceUsd: z.number().nonnegative(),
});

export const pricingMeterSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  /** Usage dimension consumed, in base units (see src/pricing/meters.ts). */
  dimension: z.string().min(1),
  unit: z.string().min(1),
  /** Base units covered by one priced unit (e.g. 1,000,000 requests per "1M requests"). */
  unitQuantity: z.number().positive(),
  tiers: z.array(pricingTierSchema).optional(),
  /** Priced units granted free each month in addition to any zero-price tier. */
  freeUnits: z.number().nonnegative().optional(),
  freeNote: z.string().optional(),
  /** Price comes from the selected SKU's hourly rate instead of tiers. */
  skuPriced: z.boolean().optional(),
  source: z.string().optional(),
});

export const pricingSkuSchema = z.object({
  name: z.string().min(1),
  vcpu: z.number().nonnegative().optional(),
  memoryGb: z.number().nonnegative().optional(),
  hourlyUsd: z.number().nonnegative(),
});

export const pricingServiceSchema = z.object({
  id: z.string().min(1),
  provider: providerSchema,
  usageKind: z.string().min(1),
  region: z.string().min(1),
  meters: z.array(pricingMeterSchema).min(1),
  skus: z.array(pricingSkuSchema).optional(),
  skuByStrategy: z.record(z.string(), z.string()).optional(),
  sourceLabel: z.string().min(1),
  sourceUrl: z.string().optional(),
  snapshotDate: z.string().min(1),
  caveats: z.array(z.string()),
});