/**
 * How many cloud designers run inside one `/api/review/step` call.
 *
 * - `per_provider` (default): AWS then Azure on separate HTTP calls.
 * - `all`: both providers in parallel (use with `LLM_MAX_CONCURRENCY` ≥ 2).
 */
export type DesignChunkMode = "per_provider" | "all";

const MODES: DesignChunkMode[] = ["per_provider", "all"];

export function parseDesignChunkMode(raw = process.env.DESIGN_CHUNK_MODE): DesignChunkMode {
  const value = (raw ?? "per_provider").trim().toLowerCase();
  if (MODES.includes(value as DesignChunkMode)) {
    return value as DesignChunkMode;
  }
  return "per_provider";
}