import { randomUUID } from "node:crypto";

import { z } from "zod";

import { reviewRequestSchema } from "@/src/schemas";
import { buildReviewIntakeFromRaw, toReviewRequestBody } from "./review-intake";

const rawOnlySchema = z.object({
  projectDescription: z.string().min(10).max(12_000),
  sessionId: z.string().uuid().optional(),
});

export function parseReviewRequestBody(body: unknown) {
  const full = reviewRequestSchema.safeParse(body);
  if (full.success) {
    return full;
  }

  const raw = rawOnlySchema.safeParse(body);
  if (raw.success) {
    const sessionId = raw.data.sessionId ?? randomUUID();
    return reviewRequestSchema.safeParse(
      toReviewRequestBody(
        buildReviewIntakeFromRaw(raw.data.projectDescription),
        sessionId,
      ),
    );
  }

  return full;
}