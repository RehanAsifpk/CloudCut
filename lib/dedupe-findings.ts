import type { ReviewFinding } from "@/src/types";

const SEVERITY_RANK: Record<ReviewFinding["severity"], number> = {
  info: 0,
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Map varied reviewer titles to a stable topic key for merging. */
export function findingTopicKey(finding: ReviewFinding): string {
  const t = normalizeText(finding.title);
  if (t.startsWith("modelling ")) {
    return `modelling:${t.slice(0, 64)}`;
  }
  if (
    t.includes("data sensit") ||
    t.includes("encryption") ||
    t.includes("access control")
  ) {
    return "data-sensitivity-encryption";
  }
  if (t.includes("latency") || t.includes("response time")) {
    return "api-latency";
  }
  if (
    t.includes("dlq") ||
    t.includes("dead letter") ||
    (t.includes("async") && (t.includes("queue") || t.includes("retry")))
  ) {
    return "async-queue-reliability";
  }
  if (t.includes("cold start")) {
    return "cold-start";
  }
  if (t.includes("monitoring") || t.includes("alerting") || t.includes("observability")) {
    return "observability-alerting";
  }
  if (t.includes("single point") || t.includes("spof")) {
    return "availability-spof";
  }
  if (t.includes("budget") || t.includes("cost exceed")) {
    return "cost-budget";
  }
  if (t.includes("peak concurrency") || t.includes("unknown peak")) {
    return "unknown-peak-load";
  }
  if (t.includes("api key") || t.includes("secret")) {
    return "secrets-integrations";
  }
  return `title:${t.slice(0, 64)}`;
}

function strongerSeverity(
  a: ReviewFinding["severity"],
  b: ReviewFinding["severity"],
): ReviewFinding["severity"] {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}

function mergeRecommendations(a: string, b: string): string {
  const parts = new Set(
    `${a} ${b}`
      .split(/[.;]\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length > 8),
  );
  if (parts.size <= 1) {
    return a.length >= b.length ? a : b;
  }
  return [...parts].slice(0, 4).join(". ");
}

export function dedupeFindings(findings: ReviewFinding[]): ReviewFinding[] {
  const groups = new Map<string, ReviewFinding>();

  for (const finding of findings) {
    const key = findingTopicKey(finding);
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, { ...finding });
      continue;
    }

    const affected = new Set([
      ...existing.affectedComponentIds,
      ...finding.affectedComponentIds,
    ]);
    const title =
      existing.title.length >= finding.title.length
        ? existing.title
        : finding.title;
    const description =
      existing.description.length >= finding.description.length
        ? existing.description
        : finding.description;
    const evidence =
      existing.evidenceOrReasoning.length >= finding.evidenceOrReasoning.length
        ? existing.evidenceOrReasoning
        : finding.evidenceOrReasoning;

    groups.set(key, {
      reviewer: existing.reviewer,
      severity: strongerSeverity(existing.severity, finding.severity),
      title,
      description,
      affectedComponentIds: [...affected],
      evidenceOrReasoning: evidence,
      recommendation: mergeRecommendations(
        existing.recommendation,
        finding.recommendation,
      ),
      blocksRecommendation:
        existing.blocksRecommendation || finding.blocksRecommendation,
    });
  }

  return [...groups.values()];
}