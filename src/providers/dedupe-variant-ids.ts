import type { ArchitectureVariant } from "@/src/types";

/** LLMs often reuse ids (e.g. two `aws-balanced-1`); enforce uniqueness before costing/report. */
export function dedupeVariantIds(
  variants: ArchitectureVariant[],
): ArchitectureVariant[] {
  const used = new Set<string>();
  return variants.map((variant, index) => {
    let id = variant.id;
    if (!id) {
      id = `${variant.provider}-variant-${index + 1}`;
    }
    if (!used.has(id)) {
      used.add(id);
      return { ...variant, id };
    }
    let suffix = 2;
    let candidate = `${id}-${suffix}`;
    while (used.has(candidate)) {
      suffix += 1;
      candidate = `${id}-${suffix}`;
    }
    used.add(candidate);
    return { ...variant, id: candidate };
  });
}