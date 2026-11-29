import { afterEach, describe, expect, it } from "vitest";

import { parseDesignChunkMode } from "@/lib/design-chunk-mode";

describe("parseDesignChunkMode", () => {
  const prev = process.env.DESIGN_CHUNK_MODE;

  afterEach(() => {
    if (prev === undefined) {
      delete process.env.DESIGN_CHUNK_MODE;
    } else {
      process.env.DESIGN_CHUNK_MODE = prev;
    }
  });

  it("defaults to per_provider", () => {
    delete process.env.DESIGN_CHUNK_MODE;
    expect(parseDesignChunkMode()).toBe("per_provider");
  });

  it("accepts all", () => {
    process.env.DESIGN_CHUNK_MODE = "all";
    expect(parseDesignChunkMode()).toBe("all");
  });
});