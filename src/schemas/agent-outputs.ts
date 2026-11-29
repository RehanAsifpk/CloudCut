import { z } from "zod";

import {
  architectureVariantSchema,
  logicalArchitectureSchema,
  requirementsModelSchema,
  reviewFindingSchema,
} from "./domains";

export const providerDesignResponseSchema = z.object({
  variants: z.array(architectureVariantSchema).min(1).max(2),
});

export const reviewerResponseSchema = z.object({
  findings: z.array(
    reviewFindingSchema.omit({ reviewer: true }).extend({
      reviewer: z.enum(["performance", "security_reliability"]).optional(),
    }),
  ),
});

export const criticResponseSchema = z.object({
  findings: z.array(
    reviewFindingSchema.omit({ reviewer: true }).extend({
      reviewer: z.literal("critic").optional(),
    }),
  ),
  needsRevision: z.boolean(),
  revisionSummary: z.string().optional(),
  targetVariantIds: z.array(z.string()).optional(),
});

export const composerResponseSchema = z.object({
  recommendedVariantId: z.string().min(1),
  recommendationRationale: z.string().min(1),
  crossVariantRisks: z.array(z.string()),
  implementationRoadmap: z.array(
    z.object({
      phase: z.string().min(1),
      tasks: z.array(z.string().min(1)),
    }),
  ),
  variantScores: z.array(
    z.object({
      variantId: z.string().min(1),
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
      }),
    }),
  ),
});

export {
  logicalArchitectureSchema,
  requirementsModelSchema,
};