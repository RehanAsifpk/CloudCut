import { describe, expect, it } from "vitest";

import { computeLocomotion } from "@/src/campus/locomotion";
import { pathBetweenBuildings } from "@/src/campus/city-layout";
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
});