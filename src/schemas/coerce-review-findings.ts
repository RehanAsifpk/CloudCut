import { z } from "zod";

import { reviewFindingSchema } from "./domains";
import {
  arrayifyStrings,
  asString,
  pickEnum,
  unwrapEnvelope,
} from "./llm-coerce-utils";

const SEVERITIES = [
  "info",
  "low",
  "medium",
  "high",
  "critical",
] as const;

const REVIEWERS = [
  "performance",
  "security_reliability",
  "reliability",
  "cost",
  "critic",
] as const;

type Reviewer = (typeof REVIEWERS)[number];

function mapReviewer(value: unknown, index: number): Reviewer {
  const raw = asString(value).toLowerCase();
  if (raw.includes("cost") || raw.includes("budget") || raw.includes("pricing")) {
    return "cost";
  }
  if (raw.includes("critic")) {
    return "critic";
  }
  if (raw.includes("reliab") && !raw.includes("security")) {
    return "reliability";
  }
  if (raw.includes("security")) {
    return "security_reliability";
  }
  if (raw.includes("performance") || raw.includes("scal")) {
    return "performance";
  }
  return index % 2 === 0 ? "performance" : "security_reliability";
}

function normalizeFinding(raw: unknown, index: number): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const f = raw as Record<string, unknown>;

  const statedTitle = asString(f.title ?? f.name ?? f.summary ?? f.issue, "");
  const detail = asString(f.description ?? f.details ?? f.message, "");
  if (!statedTitle && !detail) {
    return null;
  }
  const title = statedTitle || detail.split(/(?<=[.!?])\s/)[0]!.slice(0, 90);
  const description = asString(
    f.description ?? f.details ?? f.message ?? f.summary ?? f.issue ?? title,
    title,
  );
  const evidenceOrReasoning = asString(
    f.evidenceOrReasoning ?? f.evidence ?? f.reasoning ?? f.rationale ?? description,
    description,
  );
  const recommendation = asString(
    f.recommendation ?? f.suggestion ?? f.action ?? f.remediation,
    "Review and validate against workload requirements.",
  );

  return {
    reviewer: mapReviewer(f.reviewer ?? f.type ?? f.category, index),
    severity: pickEnum(f.severity ?? f.level ?? f.risk, SEVERITIES, "medium"),
    title,
    description,
    affectedComponentIds: arrayifyStrings(
      f.affectedComponentIds ??
        f.componentIds ??
        f.affectedComponents ??
        f.components,
    ),
    evidenceOrReasoning,
    recommendation,
    blocksRecommendation: Boolean(
      f.blocksRecommendation ?? f.blocker ?? f.isBlocker ?? false,
    ),
  };
}

export function preprocessFindingsResponse(input: unknown): unknown {
  const root = unwrapEnvelope(input, [
    "review",
    "response",
    "result",
    "combinedReview",
  ]);

  let findingsRaw: unknown = [];
  if (Array.isArray(input)) {
    findingsRaw = input;
  } else if (Array.isArray(root)) {
    findingsRaw = root;
  } else if (root && typeof root === "object") {
    const obj = root as Record<string, unknown>;
    findingsRaw = obj.findings ?? obj.issues ?? obj.risks ?? [];
  } else if (input && typeof input === "object") {
    const obj = input as Record<string, unknown>;
    findingsRaw = obj.findings ?? obj.issues ?? obj.risks ?? [];
  }

  const findings: Record<string, unknown>[] = [];
  if (Array.isArray(findingsRaw)) {
    for (let i = 0; i < findingsRaw.length; i += 1) {
      const normalized = normalizeFinding(findingsRaw[i], i);
      if (normalized) {
        findings.push(normalized);
      }
    }
  }

  return { findings };
}

export const combinedReviewFromLlmSchema = z.preprocess(
  preprocessFindingsResponse,
  z.object({
    findings: z.array(reviewFindingSchema),
  }),
);

function preprocessCombinedBatchResponse(input: unknown): unknown {
  if (!input || typeof input !== "object") {
    return { reviews: [] };
  }
  const obj = input as Record<string, unknown>;
  const reviewsRaw = obj.reviews ?? obj.results ?? obj.variants ?? [];
  const reviews: Array<{ variantId: string; findings: unknown[] }> = [];

  if (Array.isArray(reviewsRaw)) {
    for (const item of reviewsRaw) {
      if (!item || typeof item !== "object") {
        continue;
      }
      const row = item as Record<string, unknown>;
      const variantId = asString(row.variantId ?? row.id, "");
      if (!variantId) {
        continue;
      }
      const findingsPack = preprocessFindingsResponse({
        findings: row.findings ?? row.issues,
      }) as { findings: unknown[] };
      reviews.push({ variantId, findings: findingsPack.findings });
    }
  }

  return { reviews };
}

export const combinedReviewBatchFromLlmSchema = z.preprocess(
  preprocessCombinedBatchResponse,
  z.object({
    reviews: z.array(
      z.object({
        variantId: z.string().min(1),
        findings: z.array(reviewFindingSchema),
      }),
    ),
  }),
);

export function preprocessCriticResponse(input: unknown): unknown {
  const root =
    input && typeof input === "object"
      ? (input as Record<string, unknown>)
      : {};
  const base = preprocessFindingsResponse({
    findings: root.findings ?? root.criticFindings ?? root.issues ?? [],
  }) as { findings: Record<string, unknown>[] };

  return {
    findings: base.findings.map((finding) => {
      const title = asString(finding.title);
      const description = asString(finding.description);
      const budgetConcern = /budget|cost exceed|exceeds.*budget/i.test(
        `${title} ${description}`,
      );
      return {
        ...finding,
        reviewer: "critic",
        blocksRecommendation: Boolean(finding.blocksRecommendation) || budgetConcern,
      };
    }),
    needsRevision: Boolean(
      root.needsRevision ?? root.needs_revision ?? root.revise ?? false,
    ),
    revisionSummary:
      asString(root.revisionSummary ?? root.summary ?? root.revision, "") ||
      undefined,
    targetVariantIds: arrayifyStrings(
      root.targetVariantIds ?? root.targets ?? root.variantIds,
    ),
  };
}

export const criticFromLlmSchema = z.preprocess(
  preprocessCriticResponse,
  z.object({
    findings: z.array(reviewFindingSchema),
    needsRevision: z.boolean(),
    revisionSummary: z.string().optional(),
    targetVariantIds: z.array(z.string()).optional(),
  }),
);