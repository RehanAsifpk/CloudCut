export const maxDuration = 300;

import { parseReviewRequestBody } from "@/lib/normalize-review-request";
import { runReview } from "@/src/orchestration/run-review";
import type { CloudCutEvent } from "@/src/types";

type StreamLine =
  | { type: "event"; event: CloudCutEvent }
  | {
      type: "done";
      sessionId: string;
      status: string;
      report?: unknown;
      clarificationQuestions?: string[];
      warning?: string;
      error?: string;
    }
  | { type: "error"; message: string };

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const parsed = parseReviewRequestBody(body);
  if (!parsed.success) {
    return new Response(
      JSON.stringify({
        error: "Invalid review request",
        details: parsed.error.flatten(),
      }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: StreamLine) => {
        controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
      };

      try {
        const result = await runReview(parsed.data, {
          onEvent: (event) => send({ type: "event", event }),
        });

        send({
          type: "done",
          sessionId: result.sessionId,
          status: result.status,
          report: result.report,
          clarificationQuestions: result.clarificationQuestions,
          warning: result.warning,
          error: result.error,
        });
      } catch (err) {
        send({
          type: "error",
          message: err instanceof Error ? err.message : "Review failed",
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}