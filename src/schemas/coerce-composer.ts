import { z } from "zod";

import { composerResponseSchema } from "./agent-outputs";
import { asString, arrayifyStrings, unwrapEnvelope } from "./llm-coerce-utils";

function clampScore(value: unknown, fallback = 60): number {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number(value)
        : Number.NaN;
  if (!Number.isFinite(n)) {
    return fallback;
  }
  return Math.max(0, Math.min(100, Math.round(n)));
}

function normalizeScorecard(raw: unknown): Record<string, unknown> {
  const s =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    cost: clampScore(s.cost),
    performance: clampScore(s.performance),
    reliability: clampScore(s.reliability),
    security: clampScore(s.security),
    operationalSimplicity: clampScore(
      s.operationalSimplicity ?? s.operations ?? s.operational,
    ),
    overall: clampScore(s.overall ?? s.total),
    explanation: asString(
      s.explanation ?? s.summary,
      "Composite score based on requirements fit, risks, and indicative cost.",
    ),
  };
}

export function preprocessComposerResponse(input: unknown): unknown {
  const root = unwrapEnvelope(input, [
    "report",
    "composer",
    "response",
    "result",
  ]);
  const obj =
    root && typeof root === "object"
      ? (root as Record<string, unknown>)
      : {};

  const variantScoresRaw =
    obj.variantScores ?? obj.scores ?? obj.variant_scorecards ?? [];
  const variantScores: Record<string, unknown>[] = [];
  if (Array.isArray(variantScoresRaw)) {
    for (const item of variantScoresRaw) {
      if (!item || typeof item !== "object") {
        continue;
      }
      const row = item as Record<string, unknown>;
      const coverageRaw = row.requirementsCoverage ?? row.coverage ?? [];
      const requirementsCoverage: Record<string, unknown>[] = [];
      if (Array.isArray(coverageRaw)) {
        for (const c of coverageRaw) {
          if (!c || typeof c !== "object") {
            continue;
          }
          const cov = c as Record<string, unknown>;
          const statusRaw = asString(cov.status, "unknown")
            .toLowerCase()
            .replaceAll("-", "_");
          const status = (
            ["met", "partially_met", "not_met", "unknown"] as const
          ).includes(statusRaw as "met")
            ? (statusRaw as "met" | "partially_met" | "not_met" | "unknown")
            : "unknown";
          requirementsCoverage.push({
            requirement: asString(cov.requirement ?? cov.name, "General fit"),
            status,
            explanation: asString(
              cov.explanation ?? cov.notes,
              "Coverage assessed from architecture mapping.",
            ),
          });
        }
      }

      variantScores.push({
        variantId: asString(row.variantId ?? row.id, ""),
        requirementsCoverage,
        scorecard: normalizeScorecard(row.scorecard ?? row.scores),
      });
    }
  }

  return {
    recommendedVariantId: asString(
      obj.recommendedVariantId ?? obj.winner ?? obj.selectedVariantId,
      "",
    ),
    recommendationRationale: asString(
      obj.recommendationRationale ?? obj.rationale ?? obj.summary,
      "Recommended based on overall fit, risks, and indicative costs.",
    ),
    crossVariantRisks: arrayifyStrings(
      obj.crossVariantRisks ?? obj.risks ?? obj.sharedRisks,
    ),
    implementationRoadmap: Array.isArray(obj.implementationRoadmap)
      ? obj.implementationRoadmap
      : Array.isArray(obj.roadmap)
        ? obj.roadmap
        : [],
    variantScores,
  };
}

export const composerFromLlmSchema = z.preprocess(
  preprocessComposerResponse,
  composerResponseSchema,
);