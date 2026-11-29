/**
 * How many review lenses run inside a single `/api/review/step` invocation.
 *
 * - `per_lens` (default): one lens per HTTP call — safest on slow models / low concurrency.
 * - `all`: all lenses in one step (uses parallel `withLlmSlot` when `LLM_MAX_CONCURRENCY` > 1).
 */
export type ReviewChunkMode = "per_lens" | "all";

const MODES: ReviewChunkMode[] = ["per_lens", "all"];

export function parseReviewChunkMode(raw = process.env.REVIEW_CHUNK_MODE): ReviewChunkMode {
  const value = (raw ?? "per_lens").trim().toLowerCase();
  if (MODES.includes(value as ReviewChunkMode)) {
    return value as ReviewChunkMode;
  }
  return "per_lens";
}