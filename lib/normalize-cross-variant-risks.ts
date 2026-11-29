import { displayListItem } from "@/lib/display-text";
import type { ArchitectureVariant, ReviewFinding } from "@/src/types";

export type CrossVariantRisk = {
  title: string;
  severity: ReviewFinding["severity"];
  description: string;
  affectedVariants: string[];
  recommendation: string;
  affectedComponentIds?: string[];
  sources?: string[];
};

const SEVERITY_RANK: Record<ReviewFinding["severity"], number> = {
  info: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

function isMalformedRiskText(text: string): boolean {
  return (
    !text ||
    text.includes("[object Object]") ||
    text === "undefined" ||
    text === "null"
  );
}

function parseSeverity(value: unknown): ReviewFinding["severity"] {
  const raw = String(value ?? "medium").toLowerCase();
  if (raw.includes("critical")) return "critical";
  if (raw.includes("high")) return "high";
  if (raw.includes("low")) return "low";
  if (raw.includes("info")) return "info";
  return "medium";
}

/** Coerce composer/legacy values into structured risks (never `[object Object]`). */
export function normalizeCrossVariantRiskInput(
  item: unknown,
  fallbackVariants: string[] = [],
): CrossVariantRisk | null {
  if (item === null || item === undefined) {
    return null;
  }

  if (typeof item === "string") {
    const text = displayListItem(item);
    if (isMalformedRiskText(text)) {
      return null;
    }
    return {
      title: text.slice(0, 120),
      severity: "medium",
      description: text,
      affectedVariants: fallbackVariants,
      recommendation: "Review this risk across all shortlisted variants.",
    };
  }

  if (typeof item === "object" && !Array.isArray(item)) {
    const o = item as Record<string, unknown>;
    const title = displayListItem(
      o.title ?? o.name ?? o.risk ?? o.summary ?? "",
    );
    const description = displayListItem(
      o.description ?? o.details ?? o.message ?? title,
    );
    if (isMalformedRiskText(title) && isMalformedRiskText(description)) {
      return null;
    }
    const affectedVariants = Array.isArray(o.affectedVariants)
      ? o.affectedVariants.map((v) => String(v)).filter(Boolean)
      : fallbackVariants;
    const affectedComponentIds = Array.isArray(o.affectedComponentIds)
      ? o.affectedComponentIds.map((v) => String(v)).filter(Boolean)
      : undefined;
    return {
      title: title || description.slice(0, 80),
      severity: parseSeverity(o.severity),
      description: description || title,
      affectedVariants,
      recommendation: displayListItem(
        o.recommendation ?? o.remediation ?? "Mitigate during implementation planning.",
      ),
      affectedComponentIds,
      sources: Array.isArray(o.sources)
        ? o.sources.map((s) => String(s))
        : undefined,
    };
  }

  return null;
}

function variantHasRelationalDb(variant: ArchitectureVariant): boolean {
  return variant.components.some((c) => {
    const blob = `${c.serviceId} ${c.serviceName}`.toLowerCase();
    return (
      blob.includes("rds") ||
      blob.includes("postgres") ||
      blob.includes("sql") ||
      blob.includes("cosmos")
    );
  });
}

function findingRiskKey(finding: ReviewFinding): string {
  return `${finding.title.toLowerCase().slice(0, 48)}:${finding.reviewer}`;
}

/** Build cross-variant risks from shared architecture patterns and repeated findings. */
export function buildCrossVariantRisks(input: {
  variants: ArchitectureVariant[];
  findingsByVariant: Record<string, ReviewFinding[]>;
  composerRisks?: unknown[];
}): CrossVariantRisk[] {
  const variantIds = input.variants.map((v) => v.id);
  const risks: CrossVariantRisk[] = [];
  const seen = new Set<string>();

  const push = (risk: CrossVariantRisk) => {
    const key = normalizeText(risk.title);
    if (!key || seen.has(key)) {
      return;
    }
    seen.add(key);
    risks.push(risk);
  };

  if (
    input.variants.length >= 2 &&
    input.variants.every(variantHasRelationalDb)
  ) {
    push({
      title: "Shared relational database dependency",
      severity: "medium",
      description:
        "All shortlisted variants rely on a managed relational database for core application data.",
      affectedVariants: variantIds,
      recommendation:
        "Define backup, restore, and availability configuration per your RTO/RPO; right-size capacity for stated workload volume.",
      affectedComponentIds: input.variants
        .flatMap((v) =>
          v.components.filter((c) =>
            `${c.serviceId}`.toLowerCase().includes("rds"),
          ),
        )
        .map((c) => c.id)
        .slice(0, 6),
      sources: ["deterministic_architecture_analysis"],
    });
  }

  const byFindingKey = new Map<
    string,
    { finding: ReviewFinding; variants: Set<string> }
  >();
  for (const variant of input.variants) {
    for (const finding of input.findingsByVariant[variant.id] ?? []) {
      const key = findingRiskKey(finding);
      const row = byFindingKey.get(key) ?? {
        finding,
        variants: new Set<string>(),
      };
      row.variants.add(variant.id);
      if (
        SEVERITY_RANK[finding.severity] >
        SEVERITY_RANK[row.finding.severity]
      ) {
        row.finding = finding;
      }
      byFindingKey.set(key, row);
    }
  }

  for (const { finding, variants } of byFindingKey.values()) {
    if (variants.size < 2) {
      continue;
    }
    push({
      title: finding.title,
      severity: finding.severity,
      description: finding.description,
      affectedVariants: [...variants],
      recommendation: finding.recommendation,
      affectedComponentIds:
        finding.affectedComponentIds.length > 0
          ? finding.affectedComponentIds
          : undefined,
      sources: [finding.reviewer],
    });
  }

  for (const raw of input.composerRisks ?? []) {
    const normalized = normalizeCrossVariantRiskInput(raw, variantIds);
    if (normalized) {
      push(normalized);
    }
  }

  return risks;
}

function normalizeText(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

export function dedupeCrossVariantRisks(
  risks: CrossVariantRisk[],
): CrossVariantRisk[] {
  const byTitle = new Map<string, CrossVariantRisk>();

  for (const risk of risks) {
    const key = normalizeText(risk.title);
    const existing = byTitle.get(key);
    if (!existing) {
      byTitle.set(key, { ...risk });
      continue;
    }
    const variants = new Set([
      ...existing.affectedVariants,
      ...risk.affectedVariants,
    ]);
    byTitle.set(key, {
      ...existing,
      severity:
        SEVERITY_RANK[risk.severity] > SEVERITY_RANK[existing.severity]
          ? risk.severity
          : existing.severity,
      description:
        existing.description.length >= risk.description.length
          ? existing.description
          : risk.description,
      affectedVariants: [...variants],
      recommendation:
        existing.recommendation.length >= risk.recommendation.length
          ? existing.recommendation
          : risk.recommendation,
      sources: [...new Set([...(existing.sources ?? []), ...(risk.sources ?? [])])],
    });
  }

  return [...byTitle.values()];
}