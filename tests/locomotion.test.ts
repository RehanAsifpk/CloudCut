import { describe, expect, it } from "vitest";

import { computeLocomotion } from "@/src/campus/locomotion";
import { pathBetweenBuildings } from "@/src/campus/city-layout";
import {
  CAMPUS_EVENT_SPACING_MS,
  campusSimulationTimeMs,
} from "@/src/campus/session-clock";
import type { CloudCutEvent } from "@/src/types";

describe("locomotion", () => {
  it("builds a path between command and requirements", () => {
    const path = pathBetweenBuildings("command_center", "requirements_lab");
    expect(path.length).toBeGreaterThan(2);
  });

  it("places orchestrator near command when started", () => {
    const events: CloudCutEvent[] = [
      {
        eventId: "1",
        sessionId: "s",
        sequence: 1,
        timestamp: new Date().toISOString(),
        type: "agent_started",
        agentId: "orchestrator",
        buildingId: "command_center",
        title: "start",
        message: "go",
      },
    ];
    const poses = computeLocomotion(events, 500);
    expect(poses.orchestrator.buildingId).toBe("command_center");
    expect(poses.orchestrator.anim).toBe("work");
  });

  it("animates orchestrator walking between buildings after a visit handoff", () => {
    const events: CloudCutEvent[] = [
      {
        eventId: "1",
        sessionId: "s",
        sequence: 0,
        timestamp: new Date().toISOString(),
        type: "agent_handoff",
        agentId: "orchestrator",
        buildingId: "requirements_lab",
        title: "Visit",
        message: "Visiting Requirements Lab",
      },
    ];
    const home = computeLocomotion(events, 0);
    const mid = computeLocomotion(events, campusSimulationTimeMs(0, 1_800));
    expect(mid.orchestrator.anim).toBe("walk");
    const moved =
      Math.hypot(
        mid.orchestrator.position[0] - home.orchestrator.position[0],
        mid.orchestrator.position[2] - home.orchestrator.position[2],
      ) > 0.2;
    expect(moved).toBe(true);
    expect(mid.orchestrator.buildingId).toBe("requirements_lab");
    expect(CAMPUS_EVENT_SPACING_MS).toBeGreaterThan(0);
  });
});