import { describe, expect, it } from "vitest";

import { sanitizeExternalErrorMessage } from "@/src/lib/guardrails/sanitize-external-error";

describe("sanitizeExternalErrorMessage", () => {
  it("redacts OpenRouter key admin URLs", () => {
    const raw =
      "402 credits: visit https://openrouter.ai/workspaces/default/keys/63659c8a6835a436ec2b385c4f00568de601178c6d347a041cea62e62025d10a and adjust";
    expect(sanitizeExternalErrorMessage(raw)).not.toContain("openrouter.ai");
    expect(sanitizeExternalErrorMessage(raw)).toContain("[redacted");
  });

  it("redacts sk- style tokens", () => {
    expect(sanitizeExternalErrorMessage("key sk-or-v1-abcdefghijklmnop")).toContain(
      "[redacted-api-key]",
    );
  });
});