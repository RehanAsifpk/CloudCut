import { describe, expect, it } from "vitest";

import { deriveAvatarStates } from "@/src/campus/derive-avatar-states";
import type { CloudCutEvent } from "@/src/types";

function event(
  partial: Pick<CloudCutEvent, "type" | "agentId" | "buildingId" | "sequence">,
): CloudCutEvent {
  return {
    eventId: `evt-${partial.sequence}`,
    sessionId: "session-test",
    sequence: partial.sequence,
    timestamp: new Date().toISOString(),
    type: partial.type,
    agentId: partial.agentId,
    buildingId: partial.buildingId,
    title: partial.type,
    message: "test",
  };
}

describe("deriveAvatarStates", () => {
  it("moves requirements analyst to requirements_lab when started", () => {
    const states = deriveAvatarStates([
      event({
        type: "agent_started",
        agentId: "requirements_analyst",
        buildingId: "requirements_lab",
        sequence: 1,
      }),
    ]);
    expect(states.requirements_analyst.buildingId).toBe("requirements_lab");
    expect(states.requirements_analyst.status).toBe("working");
  });

  it("highlights solution gallery after final report", () => {
    const states = deriveAvatarStates([
      event({
        type: "final_report_ready",
        agentId: "report_composer",
        buildingId: "solution_gallery",
        sequence: 5,
      }),
    ]);
    expect(states.report_composer.buildingId).toBe("solution_gallery");
    expect(states.report_composer.highlight).toBe(false);
    expect(states.report_composer.status).toBe("completed");
  });

  it("idles agents after session_completed", () => {
    const states = deriveAvatarStates([
      event({
        type: "agent_started",
        agentId: "requirements_analyst",
        buildingId: "requirements_lab",
        sequence: 1,
      }),
      event({
        type: "session_completed",
        agentId: "orchestrator",
        buildingId: "command_center",
        sequence: 99,
      }),
    ]);
    expect(states.requirements_analyst.status).toBe("idle");
  });
});