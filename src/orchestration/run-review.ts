import { randomUUID } from "node:crypto";

import type { CloudCutEvent, FinalArchitectureReport, ReviewRequest } from "@/src/types";

import { executeReviewWorkflowStep } from "./execute-review-workflow-step";
import type { ReviewWorkflowState } from "./review-workflow-state";

export type ReviewResponse = {
  sessionId: string;
  status: "completed" | "needs_clarification" | "failed" | "partial" | "rejected";
  events: CloudCutEvent[];
  report?: FinalArchitectureReport;
  clarificationQuestions?: string[];
  error?: string;
  warning?: string;
  rejectionCode?: "irrelevant_brief";
};

export type RunReviewOptions = {
  onEvent?: (event: CloudCutEvent) => void;
  /** Skip LLM report composer (bench / tests). */
  useFallbackComposer?: boolean;
};

/**
 * Runs the full review by chaining workflow steps in-process (bench, `/api/review/stream`).
 * The workspace UI uses `POST /api/review/step` once per step — same paths and per-step budgets everywhere.
 */
export async function runReview(
  request: ReviewRequest,
  options?: RunReviewOptions,
): Promise<ReviewResponse> {
  const sessionId = request.sessionId ?? randomUUID();
  const req = { ...request, sessionId };
  let state: ReviewWorkflowState | undefined;
  const events: CloudCutEvent[] = [];

  for (let guard = 0; guard < 32; guard += 1) {
    const step = await executeReviewWorkflowStep(req, state, {
      onEvent: (event) => {
        events.push(event);
        options?.onEvent?.(event);
      },
      useFallbackComposer: options?.useFallbackComposer,
    });

    if (step.status === "continue") {
      state = step.state;
      if (!state.nextStep) {
        return {
          sessionId: step.sessionId,
          status: "failed",
          events,
          error: "Workflow returned continue without a next step.",
        };
      }
      continue;
    }

    return {
      sessionId: step.sessionId,
      status: step.status,
      events,
      report: step.report,
      clarificationQuestions: step.clarificationQuestions,
      error: step.error,
      warning: step.warning,
      rejectionCode: step.rejectionCode,
    };
  }

  return {
    sessionId,
    status: "failed",
    events,
    error: "Workflow exceeded maximum step count.",
  };
}