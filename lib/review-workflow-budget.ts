/** Minimum step budget (30 seconds). */
export const WORKFLOW_BUDGET_MIN_MS = 30_000;

/** Stop a step when less than this remains (reserve for serialization / response). */
export const WORKFLOW_TIME_RESERVE_MS = 15_000;

/** Default per-step wall clock — matches Vercel Hobby `maxDuration` (60s) with headroom. */
export const DEFAULT_STEP_BUDGET_MS = 55_000;

/**
 * Per-step wall clock for each `POST /api/review/step` invocation.
 * Same default everywhere (local `npm run dev` and Vercel production); override only via env.
 */
export function parseStepBudgetMs(): number {
  const raw = process.env.REVIEW_STEP_BUDGET_MS;
  if (raw !== undefined && raw.trim() !== "") {
    const n = Number.parseInt(raw, 10);
    if (Number.isFinite(n) && n >= WORKFLOW_BUDGET_MIN_MS) {
      return n;
    }
  }
  return DEFAULT_STEP_BUDGET_MS;
}