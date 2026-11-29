import { findPricing } from "@/src/pricing/load-pricing";
import type { ArchitectureVariant } from "@/src/types";

/**
 * Usage kinds where two components on the same service are one resource billed once
 * (a second bucket, a second Glue job, a second log sink). Instance-billed kinds are excluded
 * because two database or cache instances are genuinely two bills.
 */
const MERGEABLE_KINDS = new Set([
  "object-storage",
  "archive-storage",
  "batch-containers",
  "batch-vm",
  "etl",
  "spark",
  "query-scan",
  "warehouse",
  "warehouse-provisioned",
  "scheduler",
  "workflow",
  "observability",
  "tracing",
  "secrets",
  "kms",
]);

export type ConsolidationNote = { serviceName: string; merged: number };

/** Merge components that map the same service to several roles so it is listed and billed once. */
export function consolidateDuplicateServices(variant: ArchitectureVariant): ArchitectureVariant & { consolidated?: ConsolidationNote[] } {
  const keep: ArchitectureVariant["components"] = [];
  const notes: ConsolidationNote[] = [];
  for (const component of variant.components) {
    const kind = findPricing(variant.provider, component.serviceId)?.usageKind;
    const existing = kind && MERGEABLE_KINDS.has(kind) ? keep.find((c) => c.serviceId === component.serviceId) : undefined;
    if (!existing) {
      keep.push({ ...component, configuration: { ...component.configuration }, limitations: [...component.limitations] });
      continue;
    }
    if (!existing.purpose.includes(component.purpose)) existing.purpose = `${existing.purpose}; ${component.purpose}`;
    existing.configuration = { ...component.configuration, ...existing.configuration };
    existing.limitations = [...new Set([...existing.limitations, ...component.limitations])];
    existing.alternativeConsidered ??= component.alternativeConsidered;
    const note = notes.find((n) => n.serviceName === existing.serviceName);
    if (note) note.merged += 1;
    else notes.push({ serviceName: existing.serviceName, merged: 1 });
  }
  if (notes.length === 0) return variant;
  return {
    ...variant,
    components: keep,
    assumptions: [
      ...variant.assumptions,
      ...notes.map((n) => `${n.serviceName} was mapped to ${n.merged + 1} roles; merged into one component so it is billed once.`),
    ],
  };
}
