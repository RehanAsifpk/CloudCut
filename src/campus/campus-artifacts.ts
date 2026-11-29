import type { ArchitectureVariant, CloudCutEvent, CostEstimate, ReviewFinding } from "@/src/types";

export type CampusVariantSummary = {
  id: string;
  name: string;
  provider: "aws" | "azure";
  strategy: string;
  services: string[];
};

export type CampusVariantFindings = { variantId: string; high: number; medium: number; low: number };

export type CampusRevision = { round: number; changes: string[]; sequence: number };

export type CampusWinner = { variantId: string; name?: string; provider?: string; costUsd?: number };

export type CampusArtifacts = {
  variants: CampusVariantSummary[];
  costs: Record<string, number>;
  findings: Record<string, CampusVariantFindings>;
  revision?: CampusRevision;
  winner?: CampusWinner;
};

/* ---------- producers (server side, attached to event.data) ---------- */

export function variantSummariesForEvent(variants: ArchitectureVariant[]): CampusVariantSummary[] {
  return variants.map((v) => ({
    id: v.id,
    name: v.name,
    provider: v.provider,
    strategy: v.strategy,
    services: [...new Set(v.components.map((c) => c.serviceName))].slice(0, 10),
  }));
}

export function costsForEvent(costs: CostEstimate[]): Array<{ variantId: string; usd: number }> {
  return costs
    .filter((c) => typeof c.totalMonthlyExpectedUsd === "number")
    .map((c) => ({ variantId: c.variantId, usd: Math.round(c.totalMonthlyExpectedUsd! * 100) / 100 }));
}

export function findingCountsForEvent(
  findingsByVariant: Array<{ variantId: string; findings: ReviewFinding[] }>,
): CampusVariantFindings[] {
  return findingsByVariant.map(({ variantId, findings }) => ({
    variantId,
    high: findings.filter((f) => f.severity === "high" || f.severity === "critical").length,
    medium: findings.filter((f) => f.severity === "medium").length,
    low: findings.filter((f) => f.severity === "low").length,
  }));
}

/* ---------- consumer (client side) ---------- */

function asArray<T>(value: unknown, guard: (v: unknown) => v is T): T[] {
  return Array.isArray(value) ? value.filter(guard) : [];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

const isVariant = (v: unknown): v is CampusVariantSummary =>
  isObj(v) && typeof v.id === "string" && (v.provider === "aws" || v.provider === "azure") && Array.isArray(v.services);

const isCost = (v: unknown): v is { variantId: string; usd: number } =>
  isObj(v) && typeof v.variantId === "string" && typeof v.usd === "number";

const isFindingCount = (v: unknown): v is CampusVariantFindings =>
  isObj(v) && typeof v.variantId === "string" && typeof v.high === "number";

/** Folds the event stream into what the campus can visualise. Tolerates older events without data. */
export function deriveCampusArtifacts(events: CloudCutEvent[]): CampusArtifacts {
  const out: CampusArtifacts = { variants: [], costs: {}, findings: {} };
  const applyVariants = (list: CampusVariantSummary[]) => {
    if (list.length > 0) out.variants = list;
  };
  const applyCosts = (list: Array<{ variantId: string; usd: number }>) => {
    for (const c of list) out.costs[c.variantId] = c.usd;
  };

  for (const e of events) {
    const d = e.data;
    if (!d) continue;
    if (e.type === "variants_generated") {
      applyVariants(asArray(d.variants, isVariant));
    } else if (e.type === "cost_estimates_completed") {
      applyCosts(asArray(d.costs, isCost));
    } else if (e.type === "reviews_completed") {
      for (const f of asArray(d.findings, isFindingCount)) out.findings[f.variantId] = f;
    } else if (isObj(d.revision)) {
      const r = d.revision;
      applyVariants(asArray(r.variants, isVariant));
      applyCosts(asArray(r.costs, isCost));
      for (const f of asArray(r.findings, isFindingCount)) out.findings[f.variantId] = f;
      if (typeof r.round === "number") {
        out.revision = {
          round: r.round,
          changes: Array.isArray(r.changes) ? r.changes.filter((c): c is string => typeof c === "string") : [],
          sequence: e.sequence,
        };
      }
    } else if (e.type === "final_report_ready" && typeof d.recommendedVariantId === "string") {
      const w = isObj(d.winner) ? d.winner : {};
      out.winner = {
        variantId: d.recommendedVariantId,
        name: typeof w.name === "string" ? w.name : out.variants.find((v) => v.id === d.recommendedVariantId)?.name,
        provider: typeof w.provider === "string" ? w.provider : undefined,
        costUsd: typeof w.costUsd === "number" ? w.costUsd : out.costs[d.recommendedVariantId],
      };
    }
  }
  return out;
}
