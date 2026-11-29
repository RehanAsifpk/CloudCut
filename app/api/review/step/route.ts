import { NextResponse } from "next/server";

import { parseReviewRequestBody } from "@/lib/normalize-review-request";
import { executeReviewWorkflowStep } from "@/src/orchestration/execute-review-workflow-step";
import {
  reviewStepRequestSchema,
  reviewWorkflowStateSchema,
} from "@/src/orchestration/review-workflow-state";

/** Agent-A-Thon / Vercel Hobby (Fluid compute): up to 300s per invocation. */
export const maxDuration = 300;
export const runtime = "nodejs";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const envelope = reviewStepRequestSchema.safeParse(body);
  if (!envelope.success) {
    return NextResponse.json(
      { error: "Invalid review step request", details: envelope.error.flatten() },
      { status: 400 },
    );
  }

  const parsedReq = parseReviewRequestBody(envelope.data.request);
  if (!parsedReq.success) {
    return NextResponse.json(
      { error: "Invalid review request", details: parsedReq.error.flatten() },
      { status: 400 },
    );
  }

  let state = undefined;
  if (envelope.data.state) {
    const stateOk = reviewWorkflowStateSchema.safeParse(envelope.data.state);
    if (!stateOk.success) {
      return NextResponse.json(
        { error: "Invalid workflow state", details: stateOk.error.flatten() },
        { status: 400 },
      );
    }
    state = stateOk.data;
  }

  const result = await executeReviewWorkflowStep(parsedReq.data, state);

  return NextResponse.json(result);
}