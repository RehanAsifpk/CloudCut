import { afterEach, describe, expect, it } from "vitest";

import { parseReviewChunkMode } from "@/lib/review-chunk-mode";

describe("parseReviewChunkMode", () => {
  const prev = process.env.REVIEW_CHUNK_MODE;

  afterEach(() => {
    if (prev === undefined) {
      delete process.env.REVIEW_CHUNK_MODE;
    } else {
      process.env.REVIEW_CHUNK_MODE = prev;
    }
  });

  it("defaults to per_lens", () => {
    delete process.env.REVIEW_CHUNK_MODE;
    expect(parseReviewChunkMode()).toBe("per_lens");
  });

  it("accepts all", () => {
    process.env.REVIEW_CHUNK_MODE = "all";
    expect(parseReviewChunkMode()).toBe("all");
  });

  it("falls back for unknown values", () => {
    process.env.REVIEW_CHUNK_MODE = "bogus";
    expect(parseReviewChunkMode()).toBe("per_lens");
  });
});