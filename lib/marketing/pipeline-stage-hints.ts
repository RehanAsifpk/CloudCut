/** Static demo traces for homepage pipeline hover (not live session data). */
export const PIPELINE_STAGE_HINTS: Record<string, string> = {
  brief: "You submit one plain-language workload description.",
  requirements:
    "Requirements Analyst extracts scale, budget, regions, and flags unknowns (≤3 clarifications).",
  logical: "Solution Architect produces a cloud-neutral logical architecture.",
  design:
    "AWS and Azure designers map tiers to catalogue services — two comparable variants per cloud.",
  cost: "Cost Estimator calls pricing tools only — low / expected / high monthly bands per variant.",
  reviews:
    "Performance, security, and reliability lenses review all variants against the brief.",
  critic:
    "Optimization Critic challenges weak choices; may queue design_revision before the report.",
  report: "Report Composer ranks variants, scores, rationale, and exportable summary.",
  redesign:
    "Designers rework targeted variants from findings → re-enter at Cloud variants → re-cost.",
};