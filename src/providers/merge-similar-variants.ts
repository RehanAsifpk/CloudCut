import type { ArchitectureVariant } from "@/src/types";

export function variantServiceSignature(variant: ArchitectureVariant): string {
  return [...variant.components]
    .map((c) => c.serviceId)
    .sort()
    .join("|");
}

/** Drop variants with identical service sets (keep richer narrative / lower cost tier name). */
export function mergeStructurallySimilarVariants(
  variants: ArchitectureVariant[],
): ArchitectureVariant[] {
  const kept: ArchitectureVariant[] = [];
  const seen = new Map<string, ArchitectureVariant>();

  for (const variant of variants) {
    const sig = variantServiceSignature(variant);
    const existing = seen.get(sig);
    if (!existing) {
      seen.set(sig, variant);
      kept.push(variant);
      continue;
    }
    const existingNarrative = existing.dataFlowNarrative?.length ?? 0;
    const nextNarrative = variant.dataFlowNarrative?.length ?? 0;
    if (nextNarrative > existingNarrative + 40) {
      const idx = kept.findIndex((v) => v.id === existing.id);
      if (idx >= 0) {
        kept[idx] = variant;
        seen.set(sig, variant);
      }
    }
  }
  return kept;
}