/** Upper bound on cost-agent tool+LLM turns (default 16). Lower values finish sooner with fewer catalogue probes. */
export function parseCostEstimatorMaxSteps(raw = process.env.COST_ESTIMATOR_MAX_STEPS): number {
  const fallback = 16;
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) {
    return fallback;
  }
  return Math.min(16, Math.max(6, n));
}