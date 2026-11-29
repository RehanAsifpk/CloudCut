import { describe, expect, it } from "vitest";

import {
  CAMPUS_EVENT_SPACING_MS,
  campusSimulationTimeMs,
  locomotionAnchorForNewEvents,
  maxEventTimelineMs,
  simulatedEventOffsetMs,
} from "@/src/campus/session-clock";
import type { CloudCutEvent } from "@/src/types";

function evt(
  sequence: number,
  type: CloudCutEvent["type"],
  agentId: CloudCutEvent["agentId"] = "orchestrator",
): CloudCutEvent {
  return {
    eventId: `evt-${sequence}`,
    sessionId: "s",
    sequence,
    timestamp: new Date().toISOString(),
    type,
    title: "t",
    message: "m",
    agentId,
    buildingId: "cost_center",
  };
}

describe("session-clock", () => {
  it("uses sequence spacing, not server timestamps", () => {
    expect(simulatedEventOffsetMs(evt(3, "agent_message"))).toBe(
      3 * CAMPUS_EVENT_SPACING_MS,
    );
    const events = [evt(0, "agent_started"), evt(12, "agent_handoff")];
    expect(maxEventTimelineMs(events)).toBe(12 * CAMPUS_EVENT_SPACING_MS);
  });

  it("anchors simulation at the first walk in a new event batch", () => {
    const batch1 = [
      evt(0, "agent_handoff", "orchestrator"),
      evt(1, "agent_started", "requirements_analyst"),
    ];
    expect(locomotionAnchorForNewEvents(batch1, 0)).toBe(0);

    const batch2 = [
      ...batch1,
      evt(2, "agent_message", "cost_estimator"),
      evt(3, "agent_handoff", "orchestrator"),
      evt(4, "agent_started", "cost_estimator"),
    ];
    expect(locomotionAnchorForNewEvents(batch2, 2)).toBe(
      3 * CAMPUS_EVENT_SPACING_MS,
    );
  });

  it("campusSimulationTimeMs adds live advance after anchor", () => {
    expect(campusSimulationTimeMs(10_000, 0)).toBe(10_000);
    expect(campusSimulationTimeMs(10_000, 2500)).toBe(12_500);
  });
});