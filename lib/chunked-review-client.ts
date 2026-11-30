import type {
  CloudCutEvent,
  FinalArchitectureReport,
  ReviewRequest,
} from "@/src/types";

import type { ReviewStepResponse } from "@/src/orchestration/review-workflow-state";

export type ChunkedReviewResult = {
  sessionId: string;
  status: "completed" | "needs_clarification" | "failed" | "partial" | "rejected";
  events: CloudCutEvent[];
  report?: FinalArchitectureReport;
  clarificationQuestions?: string[];
  error?: string;
  warning?: string;
  rejectionCode?: "irrelevant_brief";
};

/**
 * Client-side orchestration for `/api/review/step`. State is held in memory between HTTP calls
 * (no server database). Suitable for Vercel Hobby production.
 */
export async function runChunkedReview(
  request: ReviewRequest,
  options?: {
    onEvent?: (event: CloudCutEvent) => void;
    onStepComplete?: (step: string) => void;
  },
): Promise<ChunkedReviewResult> {
  let state: ReviewStepResponse["state"] | undefined;
  const events: CloudCutEvent[] = [];
  let warning: string | undefined;

  for (let guard = 0; guard < 32; guard += 1) {
    const response = await fetch("/api/review/step", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ request, state }),
    });

    const payload = (await response.json().catch(() => ({}))) as ReviewStepResponse & {
      error?: string;
    };

    if (!response.ok) {
      return {
        sessionId: request.sessionId ?? state?.sessionId ?? "unknown",
        status: "failed",
        events,
        error: payload.error ?? `Step HTTP ${response.status}`,
      };
    }

    for (const event of payload.events) {
      events.push(event);
      options?.onEvent?.(event);
    }
    options?.onStepComplete?.(payload.step);
    if (payload.warning) {
      warning = payload.warning;
    }

    if (payload.status === "continue") {
      state = payload.state;
      if (!state.nextStep) {
        return {
          sessionId: payload.sessionId,
          status: "failed",
          events,
          error: "Server returned continue without next step.",
        };
      }
      continue;
    }

    return {
      sessionId: payload.sessionId,
      status: payload.status,
      events,
      report: payload.report,
      clarificationQuestions: payload.clarificationQuestions,
      error: payload.error,
      warning: warning ?? payload.warning,
      rejectionCode: payload.rejectionCode,
    };
  }

  return {
    sessionId: state?.sessionId ?? request.sessionId ?? "unknown",
    status: "failed",
    events,
    error: "Exceeded maximum workflow steps.",
  };
}