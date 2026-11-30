import { randomUUID } from "node:crypto";

import { z } from "zod";

import {
  architectureVariantSchema,
  cloudCutEventSchema,
  costEstimateSchema,
  finalArchitectureReportSchema,
  logicalArchitectureSchema,
  requirementsModelSchema,
  reviewFindingSchema,
  reviewRequestSchema,
} from "@/src/schemas";
import type { Provider } from "@/src/types";

export const reviewStepIdSchema = z.enum([
  "requirements",
  "logical",
  "design_provider",
  "design_revision",
  "finalize_variants",
  "cost",
  "reviews",
  "critic",
  "revision_round",
  "compose",
]);

export type ReviewStepId = z.infer<typeof reviewStepIdSchema>;

export const criticResultSchema = z.object({
  findings: z.array(reviewFindingSchema),
  needsRevision: z.boolean(),
  revisionSummary: z.string().optional(),
  targetVariantIds: z.array(z.string()),
});

export const variantBundleSchema = z.object({
  architecture: architectureVariantSchema,
  cost: costEstimateSchema,
  findings: z.array(reviewFindingSchema),
});

export const reviewWorkflowStateSchema = z.object({
  sessionId: z.string().uuid(),
  eventSequence: z.number().int().nonnegative(),
  nextStep: reviewStepIdSchema.nullable(),
  allowedProviders: z.array(z.enum(["aws", "azure"])).min(1).max(2),
  providerFailures: z.array(z.string()),
  pendingProviders: z.array(z.enum(["aws", "azure"])),
  requirements: requirementsModelSchema.optional(),
  logical: logicalArchitectureSchema.optional(),
  variants: z.array(architectureVariantSchema),
  bundles: z.array(variantBundleSchema),
  critic: criticResultSchema.optional(),
  globalCriticTitles: z.array(z.string()),
  revisionLog: z.array(
    z.object({
      round: z.number().int(),
      summary: z.string(),
      changes: z.array(z.string()),
      addressingFindings: z.array(z.string()),
      tradeoffs: z.array(z.string()),
      variantIds: z.array(z.string()),
      verification: z.string(),
    }),
  ),
  architectureRevisionEntries: z.array(
    z.object({
      round: z.number().int(),
      variantId: z.string(),
      findingTitle: z.string(),
      status: z.enum(["addressed", "partial", "unresolved", "skipped"]),
      changesApplied: z.array(z.string()),
      verification: z.string(),
    }),
  ),
  revisionCount: z.number().int().nonnegative(),
  /** One LLM lens per `reviews` step when avoiding long single invocations (e.g. 60s hobby cap). */
  pendingReviewLenses: z
    .array(z.enum(["performance", "security_reliability", "reliability"]))
    .optional(),
  accumulatedLensReviews: z.record(z.string(), z.array(reviewFindingSchema)).optional(),
  /** Variant ids queued for AWS/Azure designer rework after critic or reviewers. */
  pendingVariantRedesigns: z.array(z.string()).optional(),
  /** True after designers have reworked variants for the current critic cycle (enables catalogue revision_round). */
  designerReworkCompletedForCriticCycle: z.boolean().optional(),
});

export type ReviewWorkflowState = z.infer<typeof reviewWorkflowStateSchema>;

export const reviewStepRequestSchema = z.object({
  request: reviewRequestSchema,
  state: reviewWorkflowStateSchema.optional(),
});

export type ReviewStepResponse = {
  sessionId: string;
  step: ReviewStepId;
  status: "continue" | "needs_clarification" | "completed" | "partial" | "failed" | "rejected";
  state: ReviewWorkflowState;
  events: z.infer<typeof cloudCutEventSchema>[];
  report?: z.infer<typeof finalArchitectureReportSchema>;
  clarificationQuestions?: string[];
  error?: string;
  warning?: string;
  rejectionCode?: "irrelevant_brief";
};

export function normalizeProviders(providers: Provider[]): Provider[] {
  const unique = [...new Set(providers)];
  return unique.filter((p) => p === "aws" || p === "azure");
}

export function initWorkflowState(request: z.infer<typeof reviewRequestSchema>): ReviewWorkflowState {
  const sessionId = request.sessionId ?? randomUUID();
  const allowedProviders = normalizeProviders(request.providers);
  return {
    sessionId,
    eventSequence: 0,
    nextStep: "requirements",
    allowedProviders,
    providerFailures: [],
    pendingProviders: [],
    variants: [],
    bundles: [],
    globalCriticTitles: [],
    revisionLog: [],
    architectureRevisionEntries: [],
    revisionCount: 0,
  };
}

export function withEventSequence(
  state: ReviewWorkflowState,
  eventSequence: number,
  nextStep: ReviewStepId | null,
): ReviewWorkflowState {
  return {
    ...state,
    eventSequence,
    nextStep,
  };
}