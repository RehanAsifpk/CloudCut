import type { Provider, ReviewRequest } from "@/src/types";

/** Normalized client payload for POST /api/review and /api/review/stream. */
export type ReviewIntake = {
  projectDescription: string;
  providers: Provider[];
  monthlyBudgetUsd?: number;
  preferredRegions: string[];
  peakConcurrentUsers?: number;
  skipClarification: boolean;
};

/** True when the brief names clouds or asks to compare — not the implicit default. */
export function hasExplicitProviderPreference(text: string): boolean {
  const lower = text.toLowerCase();
  const mentionsAws =
    /\baws\b/.test(lower) || /\bamazon web services\b/.test(lower);
  const mentionsAzure = /\bazure\b/.test(lower);
  return (
    mentionsAws ||
    mentionsAzure ||
    /\bcompare\b/.test(lower) ||
    /\bboth\s+(clouds?|providers?)\b/.test(lower) ||
    /\baws\s+and\s+azure\b/.test(lower) ||
    /\bazure\s+and\s+aws\b/.test(lower)
  );
}

export function parseProvidersFromText(text: string): Provider[] {
  const lower = text.toLowerCase();
  const mentionsAws =
    /\baws\b/.test(lower) || /\bamazon web services\b/.test(lower);
  const mentionsAzure = /\bazure\b/.test(lower);
  const compare =
    /\bcompare\b/.test(lower) ||
    /\bboth\b/.test(lower) ||
    (mentionsAws && mentionsAzure);

  if (compare || (!mentionsAws && !mentionsAzure)) {
    return ["aws", "azure"];
  }
  if (mentionsAws && !mentionsAzure) {
    return ["aws"];
  }
  if (mentionsAzure && !mentionsAws) {
    return ["azure"];
  }
  return ["aws", "azure"];
}

export function parseBudgetUsdFromText(text: string): number | undefined {
  const patterns = [
    /\$\s*([\d,]+(?:\.\d+)?)\s*(?:\/\s*mo(?:nth)?|per\s+month|monthly|a\s+month)\b/i,
    /(?:budget|spend|cap)\s*(?:of|is|:)?\s*\$?\s*([\d,]+(?:\.\d+)?)\s*(?:usd|dollars)?/i,
    /\b([\d,]+)\s*usd\s*\/?\s*mo\b/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m?.[1]) {
      const n = Number(m[1].replaceAll(",", ""));
      if (Number.isFinite(n) && n >= 0) {
        return n;
      }
    }
  }
  return undefined;
}

export function parsePeakUsersFromText(text: string): number | undefined {
  const m =
    text.match(/\b([\d,]+)\s*(?:peak\s+)?(?:concurrent\s+)?users\b/i) ??
    text.match(/\b([\d,]+)\s*mau\b/i);
  if (m?.[1]) {
    const n = Number(m[1].replaceAll(",", ""));
    if (Number.isFinite(n) && n > 0) {
      return n;
    }
  }
  return undefined;
}

export function parseRegionsFromText(text: string): string[] {
  const lower = text.toLowerCase();
  const regions: string[] = [];
  if (
    /\beu\b/.test(lower) ||
    /\beurope\b/.test(lower) ||
    /\bgdpr\b/.test(lower)
  ) {
    regions.push("eu-west-1", "westeurope");
  }
  if (
    /\bus\b/.test(lower) ||
    /\bunited states\b/.test(lower) ||
    /\busa\b/.test(lower)
  ) {
    regions.push("us-east-1");
  }
  if (/\buk\b/.test(lower) || /\bunited kingdom\b/.test(lower)) {
    regions.push("eu-west-2", "uksouth");
  }
  return [...new Set(regions)];
}

export function parseSkipClarificationFromText(text: string): boolean {
  return /\bskip\s+clarification\b/i.test(text) || /\bno\s+questions\b/i.test(text);
}

export type RawIntakeOverrides = {
  providers?: Provider[];
  monthlyBudgetUsd?: number;
  preferredRegions?: string[];
  peakConcurrentUsers?: number;
  skipClarification?: boolean;
};

export function buildReviewIntakeFromRaw(
  rawDescription: string,
  overrides?: RawIntakeOverrides,
): ReviewIntake {
  const projectDescription = rawDescription.trim();
  return {
    projectDescription,
    providers: overrides?.providers ?? parseProvidersFromText(projectDescription),
    monthlyBudgetUsd:
      overrides?.monthlyBudgetUsd ??
      parseBudgetUsdFromText(projectDescription),
    preferredRegions:
      overrides?.preferredRegions ??
      parseRegionsFromText(projectDescription),
    peakConcurrentUsers:
      overrides?.peakConcurrentUsers ??
      parsePeakUsersFromText(projectDescription),
    skipClarification:
      overrides?.skipClarification ??
      parseSkipClarificationFromText(projectDescription),
  };
}

export function toReviewRequestBody(
  intake: ReviewIntake,
  sessionId: string,
  clarificationAnswers?: Record<string, string>,
): Omit<ReviewRequest, never> {
  return {
    sessionId,
    projectDescription: intake.projectDescription,
    providers: intake.providers,
    constraints: {
      monthlyBudgetUsd: intake.monthlyBudgetUsd,
      preferredRegions: intake.preferredRegions,
      complianceRequirements: [],
      peakConcurrentUsers: intake.peakConcurrentUsers,
    },
    skipClarification: intake.skipClarification,
    clarificationAnswers,
  };
}