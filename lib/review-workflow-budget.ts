/** Minimum step budget (30 seconds). */
export const WORKFLOW_BUDGET_MIN_MS = 30_000;

/** Stop a step when less than this remains (reserve for serialization / response). */
export const WORKFLOW_TIME_RESERVE_MS = 15_000;

/** Default per-step wall clock — below Vercel Hobby max (300s) with {@link WORKFLOW_TIME_RESERVE_MS} headroom. */
export const DEFAULT_STEP_BUDGET_MS = 285_000;

/** Upper bound for `REVIEW_STEP_BUDGET_MS` — keep below Vercel function `maxDuration` (300s on Hobby). */
export const WORKFLOW_BUDGET_MAX_MS = 285_000;

/**
 * Per-step wall clock for each `POST /api/review/step` invocation.
 * Same default everywhere (local `npm run dev` and Vercel production); override only via env.
 */
export function parseStepBudgetMs(): number {
  const raw = process.env.REVIEW_STEP_BUDGET_MS;
  if (raw !== undefined && raw.trim() !== "") {
    const n = Number.parseInt(raw, 10);
    if (Number.isFinite(n) && n >= WORKFLOW_BUDGET_MIN_MS) {
      return Math.min(n, WORKFLOW_BUDGET_MAX_MS);
    }
  }
  return DEFAULT_STEP_BUDGET_MS;
}