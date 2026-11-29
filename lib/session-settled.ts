import type { CloudCutEvent } from "@/src/types";

/** True when the review workflow has finished (success, failure, or report ready). */
export function isReviewSessionSettled(events: CloudCutEvent[]): boolean {
  return events.some(
    (e) =>
      e.type === "session_completed" ||
      e.type === "final_report_ready" ||
      e.type === "session_failed",
  );
}