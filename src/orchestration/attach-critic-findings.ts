import { findingBelongsToVariant } from "@/lib/finding-scope";
import type { ArchitectureVariant, ReviewFinding } from "@/src/types";

export function attachCriticFindingsToVariants(
  bundles: Array<{
    architecture: ArchitectureVariant;
    findings: ReviewFinding[];
  }>,
  criticFindings: ReviewFinding[],
): { globalCriticTitles: string[] } {
  const global: ReviewFinding[] = [];
  const specific: ReviewFinding[] = [];

  for (const finding of criticFindings) {
    if (finding.affectedComponentIds.length === 0) {
      global.push(finding);
    } else {
      specific.push(finding);
    }
  }

  for (const bundle of bundles) {
    const ids = new Set(bundle.architecture.components.map((c) => c.id));
    const matched = specific.filter(
      (finding) =>
        finding.affectedComponentIds.some((id) => ids.has(id)) &&
        findingBelongsToVariant(finding, bundle.architecture),
    );
    bundle.findings.push(...matched);
  }

  return {
    globalCriticTitles: global.map((f) => `${f.title}: ${f.description}`),
  };
}