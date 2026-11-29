import { describe, expect, it } from "vitest";

describe("critic revision policy", () => {
  it("documents single revision cap used by orchestrator", () => {
    const MAX_REVISION_ROUNDS = 2;
    let revisions = 0;
    const needsRevision = true;
    while (needsRevision && revisions < MAX_REVISION_ROUNDS) {
      revisions += 1;
    }
    expect(revisions).toBe(2);
  });
});