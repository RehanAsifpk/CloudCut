import type { z } from "zod";

import type {
  architectureVariantSchema,
  cloudCutEventSchema,
  cloudCutEventTypeSchema,
  costEstimateSchema,
  finalArchitectureReportSchema,
  logicalArchitectureSchema,
  pricingServiceSchema,
  providerSchema,
  requirementsModelSchema,
  reviewFindingSchema,
  reviewRequestSchema,
  reviewResponseSchema,
} from "@/src/schemas";

export type Provider = z.infer<typeof providerSchema>;
export type RequirementsModel = z.infer<typeof requirementsModelSchema>;
export type LogicalArchitecture = z.infer<typeof logicalArchitectureSchema>;
export type ArchitectureVariant = z.infer<typeof architectureVariantSchema>;
export type CostEstimate = z.infer<typeof costEstimateSchema>;
export type ReviewFinding = z.infer<typeof reviewFindingSchema>;
export type FinalArchitectureReport = z.infer<
  typeof finalArchitectureReportSchema
>;
export type CloudCutEventType = z.infer<typeof cloudCutEventTypeSchema>;
export type CloudCutEvent = z.infer<typeof cloudCutEventSchema>;
export type ReviewRequest = z.infer<typeof reviewRequestSchema>;
export type ReviewResponse = z.infer<typeof reviewResponseSchema>;
export type PricingService = z.infer<typeof pricingServiceSchema>;
export type PricingMeter = PricingService["meters"][number];
export type PricingSku = NonNullable<PricingService["skus"]>[number];