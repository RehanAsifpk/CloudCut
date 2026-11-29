import { findingBelongsToVariant } from "@/lib/finding-scope";
import {
  hasDurableBuffer,
  variantHasCapability,
  workerComponents,
} from "@/src/providers/service-capabilities";
import type { ArchitectureVariant, ReviewFinding } from "@/src/types";

const SEVERITY_RANK: Record<ReviewFinding["severity"], number> = {
  info: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

const GENERIC_TITLE =
  /^(potential latency|consider implementing redundancy|data sensitivity)$/i;

const VAGUE_RECOMMENDATION =
  /^(add redundancy|implement redundancy|consider redundancy|use redundancy)\.?$/i;

function validComponentIds(variant: ArchitectureVariant): Set<string> {
  const ids = new Set<string>();
  for (const c of variant.components) {
    ids.add(c.id);
    ids.add(c.logicalComponentId);
  }
  ids.add(variant.id);
  return ids;
}

function resolveAffectedIds(
  finding: ReviewFinding,
  variant: ArchitectureVariant,
): string[] {
  const valid = validComponentIds(variant);
  const fromIds = finding.affectedComponentIds.filter((id) => valid.has(id));
  if (fromIds.length > 0) {
    return fromIds;
  }

  const blob = `${finding.title} ${finding.description} ${finding.evidenceOrReasoning}`.toLowerCase();
  const matched: string[] = [];
  for (const c of variant.components) {
    if (
      blob.includes(c.serviceName.toLowerCase()) ||
      blob.includes(c.logicalComponentId.toLowerCase()) ||
      blob.includes(c.serviceId.toLowerCase().split("-").pop() ?? "")
    ) {
      matched.push(c.id);
    }
  }
  if (matched.length > 0) {
    return matched.slice(0, 4);
  }
  if (variant.components.length > 0) {
    return [variant.components[0]!.id];
  }
  return [variant.id];
}

function hasScalingOrQueueEvidence(variant: ArchitectureVariant): boolean {
  return hasDurableBuffer(variant) || variantHasCapability(variant, ["scale-to-zero", "containers", "functions"]);
}

function refineUnsupportedSpof(
  finding: ReviewFinding,
  variant: ArchitectureVariant,
): ReviewFinding | null {
  const spof =
    /single point of failure|spof/i.test(finding.title) ||
    /single point of failure|spof/i.test(finding.description);
  if (!spof) {
    return finding;
  }

  const workers = workerComponents(variant);

  if (workers.length > 0 && hasScalingOrQueueEvidence(variant)) {
    const valid = validComponentIds(variant);
    const explicit = finding.affectedComponentIds.filter((id) => valid.has(id));
    const ids = explicit.length > 0 ? explicit : workers.map((w) => w.id);
    return {
      ...finding,
      reviewer: finding.reviewer === "performance" ? "reliability" : finding.reviewer,
      severity: "medium",
      title: "Worker recovery and scale settings are unspecified",
      description:
        "The variant includes queue- or container-backed workers, but minimum task/concurrency counts, failure recovery, and backlog alarms are not defined in the architecture object.",
      evidenceOrReasoning:
        finding.evidenceOrReasoning ||
        "Component mapping lacks explicit scale, retry, or DLQ configuration.",
      recommendation:
        "Define minimum worker capacity, scale on queue depth or CPU, bounded retries with visibility timeout, and alert on DLQ depth.",
      affectedComponentIds: ids,
      blocksRecommendation: false,
    };
  }

  if (
    finding.blocksRecommendation &&
    !finding.evidenceOrReasoning.toLowerCase().includes("component")
  ) {
    return {
      ...finding,
      severity: "low",
      blocksRecommendation: false,
      description: `${finding.description} (Unsupported as a hard blocker — verify against actual deployment configuration.)`,
    };
  }

  return finding;
}

function isTooGeneric(finding: ReviewFinding): boolean {
  if (GENERIC_TITLE.test(finding.title.trim())) {
    return true;
  }
  if (VAGUE_RECOMMENDATION.test(finding.recommendation.trim())) {
    return true;
  }
  if (
    finding.title.length < 24 &&
    finding.description.length < 40 &&
    finding.recommendation.length < 30
  ) {
    return true;
  }
  return false;
}

function enrichFinding(
  finding: ReviewFinding,
  variant: ArchitectureVariant,
): ReviewFinding {
  const serviceNames = variant.components
    .filter((c) =>
      finding.affectedComponentIds.includes(c.id) ||
      resolveAffectedIds(finding, variant).includes(c.id),
    )
    .map((c) => c.serviceName)
    .slice(0, 3);

  let evidence = finding.evidenceOrReasoning;
  if (
    serviceNames.length > 0 &&
    !serviceNames.some((n) => evidence.includes(n))
  ) {
    evidence = `${evidence} Components: ${serviceNames.join(", ")}.`;
  }

  return {
    ...finding,
    affectedComponentIds: resolveAffectedIds(finding, variant),
    evidenceOrReasoning: evidence.slice(0, 600),
  };
}

/** Drop boilerplate, remap unsupported SPOF claims, attach concrete component refs. */
export function sanitizeReviewFindings(
  findings: ReviewFinding[],
  variant: ArchitectureVariant,
): ReviewFinding[] {
  const out: ReviewFinding[] = [];

  for (const raw of findings) {
    if (!findingBelongsToVariant(raw, variant)) {
      continue;
    }
    const refined = refineUnsupportedSpof(raw, variant);
    if (!refined) {
      continue;
    }
    if (isTooGeneric(refined)) {
      continue;
    }
    const enriched = enrichFinding(refined, variant);
    if (
      enriched.affectedComponentIds.length === 0 &&
      variant.components.length > 0 &&
      enriched.reviewer !== "cost"
    ) {
      enriched.affectedComponentIds = [variant.components[0]!.id];
    }
    out.push(enriched);
  }

  return out;
}

export function capSeverityByEvidence(
  findings: ReviewFinding[],
): ReviewFinding[] {
  return findings.map((f) => {
    if (
      (f.severity === "high" || f.severity === "critical") &&
      f.evidenceOrReasoning.length < 50 &&
      !f.blocksRecommendation
    ) {
      return { ...f, severity: "medium" };
    }
    if (
      f.severity === "critical" &&
      !f.blocksRecommendation &&
      SEVERITY_RANK[f.severity] > 3
    ) {
      return { ...f, severity: "high" };
    }
    return f;
  });
}