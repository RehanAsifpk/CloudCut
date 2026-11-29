import { describe, expect, it } from "vitest";

import { dedupeStringsPreserveOrder } from "@/lib/dedupe-strings";

describe("dedupeStringsPreserveOrder", () => {
  it("removes duplicates while preserving order", () => {
    const line = "Updated configuration on Azure Service Bus (a, b)";
    expect(
      dedupeStringsPreserveOrder([line, "Added queue", line]),
    ).toEqual([line, "Added queue"]);
  });
});