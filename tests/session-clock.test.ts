import { describe, expect, it } from "vitest";

import { campusSimulationTimeMs, eventOffsetMs } from "@/src/campus/session-clock";
import type { CloudCutEvent } from "@/src/types";

describe("session-clock", () => {
  it("measures elapsed ms from first event timestamp", () => {
    const t0 = Date.now() - 5_000;
    const events: CloudCutEvent[] = [
      {
        eventId: "1",
        sessionId: "s",
        sequence: 0,
        timestamp: new Date(t0).toISOString(),
        type: "session_started",
        title: "Session",
        message: "go",
      },
    ];
    const elapsed = campusSimulationTimeMs(events);
    expect(elapsed).toBeGreaterThanOrEqual(4_900);
    expect(elapsed).toBeLessThan(6_000);
    expect(eventOffsetMs(events[0], t0)).toBe(0);
  });
});