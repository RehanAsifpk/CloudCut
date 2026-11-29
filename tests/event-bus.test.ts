import { describe, expect, it } from "vitest";

import { ReviewEventBus } from "@/src/orchestration/event-bus";
import { AGENT_BUILDINGS } from "@/src/orchestration/agents-metadata";

describe("ReviewEventBus", () => {
  it("orders sequence numbers monotonically", () => {
    const bus = new ReviewEventBus("session-test");
    bus.emit({
      type: "session_started",
      title: "Start",
      message: "m",
    });
    bus.emit({
      type: "agent_started",
      agentId: "requirements_analyst",
      buildingId: AGENT_BUILDINGS.requirements_analyst,
      title: "Agent",
      message: "working",
    });
    expect(bus.events[0]?.sequence).toBe(0);
    expect(bus.events[1]?.sequence).toBe(1);
    expect(bus.events[1]?.buildingId).toBe("requirements_lab");
  });
});