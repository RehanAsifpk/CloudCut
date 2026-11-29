import {
  enabledRequirementKeys,
  REQUIREMENT_CAPABILITIES,
  variantHasCapability,
} from "@/src/providers/service-capabilities";
import type { ArchitectureVariant, RequirementsModel, ReviewFinding } from "@/src/types";

export const MISSING_CAPABILITY_PREFIX = "Missing required capability: ";

/** Requirement flags that no component in the variant provides (by catalogue capability). */
export function missingRequirementKeys(variant: ArchitectureVariant, requirements: RequirementsModel): string[] {
  return enabledRequirementKeys(requirements).filter((key) => {
    const spec = REQUIREMENT_CAPABILITIES[key];
    return spec !== undefined && !variantHasCapability(variant, [...spec.met, ...(spec.partial ?? [])]);
  });
}

export function requirementKeyFromFindingTitle(title: string): string | undefined {
  if (!title.startsWith(MISSING_CAPABILITY_PREFIX)) return undefined;
  const label = title.slice(MISSING_CAPABILITY_PREFIX.length);
  return Object.entries(REQUIREMENT_CAPABILITIES).find(([, spec]) => spec.label === label)?.[0];
}

export function buildCoverageGapFindings(
  variant: ArchitectureVariant,
  requirements: RequirementsModel,
): ReviewFinding[] {
  return missingRequirementKeys(variant, requirements).map((key) => {
    const spec = REQUIREMENT_CAPABILITIES[key]!;
    return {
      reviewer: "critic",
      severity: "high",
      title: `${MISSING_CAPABILITY_PREFIX}${spec.label}`,
      description: `The requirements need "${spec.label}", but no service in ${variant.name} provides it (${spec.met.join(" / ")}).`,
      affectedComponentIds: variant.components.map((c) => c.id).slice(0, 2),
      evidenceOrReasoning: `Catalogue capabilities of mapped services: none of ${spec.met.join(", ")}.`,
      recommendation: `Add a managed service with ${spec.met[0]} capability.`,
      blocksRecommendation: false,
    } satisfies ReviewFinding;
  });
}
