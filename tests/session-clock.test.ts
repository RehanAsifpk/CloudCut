import { describe, expect, it } from "vitest";

import {
  campusSimulationTimeMs,
  eventOffsetMs,
  maxEventTimelineMs,
  sessionStartMs,
} from "@/src/campus/session-clock";
import type { CloudCutEvent } from "@/src/types";

function evt(
  sequence: number,
  timestampMs: number,
  sessionStart: number,
): CloudCutEvent {
  return {
    eventId: `evt-${sequence}`,
    sessionId: "s",
    sequence,
    timestamp: new Date(sessionStart + timestampMs).toISOString(),
    type: "agent_message",
    title: "t",
    message: "m",
    agentId: "orchestrator",
  };
}

describe("session-clock", () => {
  it("offsets events from session start", () => {
    const sessionStart = Date.now();
    const events = [evt(0, 0, sessionStart), evt(1, 2500, sessionStart)];
    expect(eventOffsetMs(events[0]!, sessionStartMs(events))).toBe(0);
    expect(eventOffsetMs(events[1]!, sessionStartMs(events))).toBe(2500);
  });

  it("maxEventTimelineMs follows the latest event, not wall clock", () => {
    const sessionStart = Date.now() - 600_000;
    const events = [
      evt(0, 0, sessionStart),
      evt(1, 12_000, sessionStart),
    ];
    expect(maxEventTimelineMs(events)).toBe(12_000);
  });

  it("campusSimulationTimeMs adds live advance for walk animation", () => {
    const sessionStart = Date.now();
    const events = [evt(0, 0, sessionStart)];
    expect(campusSimulationTimeMs(events, 0)).toBe(0);
    expect(campusSimulationTimeMs(events, 1800)).toBe(1800);
  });
});