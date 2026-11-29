import { dedupeParagraphs } from "@/lib/dedupe-strings";
import { buildRequirementsCoverage, type CoverageRow } from "@/lib/requirement-coverage";
import {
  ARCHETYPE_LABELS,
  inferStrategyArchetype,
} from "@/lib/variant-strategy-archetype";
import { buildWorkloadInterpretation } from "@/lib/workload-interpretation";
import { computeWeightedScorecard } from "@/lib/weighted-scoring";
import {
  componentsWithCapability,
  hasDeadLetterSupport,
  hasDurableBuffer,
  variantHasCapability,
  workerComponents,
} from "@/src/providers/service-capabilities";
import type {
  ArchitectureVariant,
  CostEstimate,
  LogicalArchitecture,
  RequirementsModel,
  ReviewFinding,
} from "@/src/types";

export type RecommendationPickContext = {
  requirements: RequirementsModel;
  variants: ArchitectureVariant[];
  costs: CostEstimate[];
  findingsByVariant: Record<string, ReviewFinding[]>;
  logical?: LogicalArchitecture;
  winnerId: string;
  runnerUpId?: string;
  scoreGap?: number;
};

function componentMechanisms(variant: ArchitectureVariant): string[] {
  const notes: string[] = [];
  const named = (caps: string[]) =>
    componentsWithCapability(variant, caps)
      .map((c) => c.serviceName)
      .slice(0, 2)
      .join(" + ");

  if (hasDurableBuffer(variant)) {
    notes.push(
      `${named(["queue", "stream-ingestion", "kafka"])} buffering work for backpressure and failure isolation${hasDeadLetterSupport(variant) ? " with dead-lettering" : ""}`,
    );
  }
  const workers = workerComponents(variant);
  if (workers.length > 0) {
    notes.push(`${workers.map((w) => w.serviceName).slice(0, 2).join(" + ")} running background work`);
  }
  if (variantHasCapability(variant, ["scale-to-zero"])) {
    notes.push(`${named(["scale-to-zero"])} scaling to zero when idle`);
  }
  if (variantHasCapability(variant, ["scheduler", "workflow"])) {
    notes.push(`${named(["scheduler", "workflow"])} for scheduling/orchestration`);
  }
  if (variantHasCapability(variant, ["relational-db", "document-db", "key-value"])) {
    notes.push(`${named(["relational-db", "document-db", "key-value"])} for application state`);
  }
  if (variantHasCapability(variant, ["cdn", "api-gateway"])) {
    notes.push(`${named(["cdn", "api-gateway"])} at the edge`);
  }
  return notes;
}

function summarizeCoverage(rows: CoverageRow[]): string {
  const gaps = rows.filter(
    (r) => r.status === "not_met" || r.status === "partially_met" || r.status === "unknown",
  );
  if (gaps.length === 0) {
    return "Requirement coverage rows are satisfied on paper for stated flags.";
  }
  const top = gaps.slice(0, 2).map((g) => `${g.requirement} (${g.status.replace("_", " ")})`);
  return `Coverage gaps to watch: ${top.join("; ")}.`;
}

function costConfidenceLine(cost: CostEstimate | undefined): string {
  if (!cost) {
    return "Indicative cost is incomplete for some catalogue entries.";
  }
  const expected = cost.totalMonthlyExpectedUsd;
  const base =
    expected !== undefined
      ? `Estimated ~$${expected.toFixed(0)}/mo infrastructure (official on-demand list prices applied to stated/assumed usage).`
      : "Total monthly cost could not be fully derived.";
  if (
    cost.estimateQuality === "incomplete" ||
    cost.estimateQuality === "illustrative" ||
    (cost.warnings?.length ?? 0) > 0
  ) {
    return `${base} Estimate quality is ${cost.estimateQuality}; validate usage assumptions before budgeting.`;
  }
  return base;
}

export function isWeakComposerRationale(text: string): boolean {
  const t = text.trim();
  if (t.length < 90) {
    return true;
  }
  if (
    /^(?:the )?\w[\w-]* (?:is )?recommended because (?:it )?(?:has |offers )?(?:the )?(?:highest|best) (?:overall )?score/i.test(
      t,
    )
  ) {
    return true;
  }
  if (
    /ranked highest|top overall score|wins on overall score/i.test(t) &&
    !/queue|worker|api|budget|coverage|reliability/i.test(t)
  ) {
    return true;
  }
  return false;
}

export function buildEvidenceBasedRecommendationRationale(
  ctx: RecommendationPickContext,
): string {
  const winner = ctx.variants.find((v) => v.id === ctx.winnerId);
  if (!winner) {
    return "No winning variant could be resolved.";
  }

  const findings = ctx.findingsByVariant[winner.id] ?? [];
  const cost = ctx.costs.find((c) => c.variantId === winner.id);
  const coverage = buildRequirementsCoverage(
    ctx.requirements,
    winner,
    ctx.logical,
  );
  const weighted = computeWeightedScorecard({
    variant: winner,
    cost,
    findings,
    requirements: ctx.requirements,
    requirementsCoverageScore: undefined,
  });

  const workload = buildWorkloadInterpretation(ctx.requirements);
  const archetype = ARCHETYPE_LABELS[inferStrategyArchetype(winner)];
  const mechanisms = componentMechanisms(winner);
  const blockers = findings.filter((f) => f.blocksRecommendation);
  const high = findings.filter(
    (f) => f.severity === "high" || f.severity === "critical",
  );

  const workloadBits: string[] = [];
  if (ctx.requirements.requirements.backgroundJobs) {
    workloadBits.push("async or batch background processing");
  }
  if (ctx.requirements.workload?.trafficPattern === "bursty") {
    workloadBits.push("bursty traffic");
  }
  if ((ctx.requirements.integrations?.length ?? 0) > 0) {
    workloadBits.push("third-party integrations");
  }

  const opening = `The ${archetype.toLowerCase()} design (${winner.name}, ${winner.id}) on ${winner.provider.toUpperCase()} is preferred${
    workloadBits.length > 0
      ? ` for this workload because it targets ${workloadBits.join(" and ")}`
      : " for this project"
  } using ${[...new Set(winner.components.map((c) => c.serviceName).filter(Boolean))]
    .slice(0, 5)
    .join(", ") || "core managed services"}.`;

  const mechanismLine =
    mechanisms.length > 0
      ? `Relevant scaling and resilience mechanisms include ${mechanisms.join("; ")}.`
      : `Architecture summary: ${winner.summary.slice(0, 240)}`;

  const tradeoff =
    ctx.runnerUpId !== undefined &&
    ctx.scoreGap !== undefined &&
    ctx.scoreGap <= 3
      ? (() => {
          const runner = ctx.variants.find((v) => v.id === ctx.runnerUpId);
          const runnerCost = ctx.costs.find((c) => c.variantId === ctx.runnerUpId);
          const runnerScore = runner
            ? computeWeightedScorecard({
                variant: runner,
                cost: runnerCost,
                findings: ctx.findingsByVariant[runner.id] ?? [],
                requirements: ctx.requirements,
              }).scorecard.overall
            : undefined;
          return `Scores are close (weighted overall ${weighted.scorecard.overall} vs ${runnerScore ?? "?"} for ${runner?.name ?? ctx.runnerUpId}, Δ≈${ctx.scoreGap.toFixed(1)}). The choice trades operational preferences and indicative cost — not a large margin of safety.`;
        })()
      : undefined;

  const conditionalParts: string[] = [];
  if (blockers.length > 0) {
    conditionalParts.push(
      `${blockers.length} blocking finding(s) remain on the chosen variant (${blockers
        .map((f) => f.title)
        .slice(0, 2)
        .join("; ")})`,
    );
  }
  if (high.length > 0 && blockers.length === 0) {
    conditionalParts.push(
      `high-severity review items still open (${high
        .map((f) => f.title)
        .slice(0, 2)
        .join("; ")})`,
    );
  }
  const openUnknowns = [
    ...workload.unknowns,
    ...ctx.requirements.unknowns,
  ].filter(Boolean);
  if (openUnknowns.length > 0) {
    conditionalParts.push(
      `unresolved assumptions such as ${openUnknowns.slice(0, 2).join("; ")}`,
    );
  }

  const conditional =
    conditionalParts.length > 0
      ? `The recommendation is conditional until clarified: ${conditionalParts.join("; ")}.`
      : undefined;

  return [
    opening,
    mechanismLine,
    summarizeCoverage(coverage),
    costConfidenceLine(cost),
    tradeoff,
    conditional,
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 2000);
}

export function mergeRecommendationRationale(
  composerText: string,
  evidenceText: string,
): string {
  const composer = composerText.trim();
  if (isWeakComposerRationale(composer)) {
    return dedupeParagraphs(evidenceText);
  }
  if (composer.length > 400 && !isWeakComposerRationale(composer)) {
    return dedupeParagraphs(`${composer}\n\n${evidenceText}`).slice(0, 2200);
  }
  return dedupeParagraphs(`${evidenceText}\n\n${composer}`).slice(0, 2200);
}