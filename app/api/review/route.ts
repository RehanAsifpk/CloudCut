import { NextResponse } from "next/server";

/** Same ceiling as production step invocations; prefer `/api/review/step` for full reviews. */
export const maxDuration = 300;

import { runReview } from "@/src/orchestration/run-review";
import { parseReviewRequestBody } from "@/lib/normalize-review-request";
import { reviewResponseSchema } from "@/src/schemas";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400 },
    );
  }

  const parsed = parseReviewRequestBody(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid review request",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  const result = await runReview(parsed.data);
  const response = reviewResponseSchema.safeParse({
    ...result,
    events: result.events,
  });

  if (!response.success) {
    return NextResponse.json(
      {
        sessionId: result.sessionId,
        status: "failed",
        events: result.events,
        error: "Internal response validation failed",
      },
      { status: 500 },
    );
  }

  const httpStatus =
    result.status === "failed"
      ? 500
      : result.status === "needs_clarification"
        ? 200
        : 200;

  return NextResponse.json(response.data, { status: httpStatus });
}