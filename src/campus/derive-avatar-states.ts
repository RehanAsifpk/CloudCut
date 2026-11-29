import { speechLineFromEvent } from "@/lib/event-display";
import { isReviewSessionSettled } from "@/lib/session-settled";
import { AGENT_BUILDINGS } from "@/src/orchestration/agents-metadata";
import type { CloudCutEvent } from "@/src/types";

import type { CampusAgentId, CampusBuildingId } from "./buildings";
import { AGENT_IDS, CAMPUS_BUILDINGS } from "./buildings";
import { BUILDING_SLOTS } from "./city-layout";

export type AvatarStatus =
  | "idle"
  | "walking"
  | "working"
  | "completed"
  | "error"
  | "needs-attention";

export type AvatarState = {
  agentId: CampusAgentId;
  buildingId: CampusBuildingId;
  status: AvatarStatus;
  message?: string;
  highlight: boolean;
};

const AGENT_OFFSETS: Partial<Record<CampusAgentId, [number, number]>> = {
  aws_designer: [-0.35, 0.35],
  azure_designer: [0.35, -0.35],
  performance_reviewer: [-0.3, 0],
  security_reviewer: [0.3, 0],
};

function isCampusAgentId(id: string): id is CampusAgentId {
  return (AGENT_IDS as readonly string[]).includes(id);
}

function isBuildingId(id: string): id is CampusBuildingId {
  return id in CAMPUS_BUILDINGS;
}

export function deriveAvatarStates(
  events: CloudCutEvent[],
): Record<CampusAgentId, AvatarState> {
  const states = Object.fromEntries(
    AGENT_IDS.map((agentId) => [
      agentId,
      {
        agentId,
        buildingId: AGENT_BUILDINGS[agentId] as CampusBuildingId,
        status: "idle" as AvatarStatus,
        highlight: false,
      },
    ]),
  ) as Record<CampusAgentId, AvatarState>;

  for (const event of events) {
    if (!event.agentId || !isCampusAgentId(event.agentId)) {
      continue;
    }

    const agentId = event.agentId;
    const buildingId =
      event.buildingId && isBuildingId(event.buildingId)
        ? event.buildingId
        : (AGENT_BUILDINGS[agentId] as CampusBuildingId);

    if (event.type === "agent_started") {
      states[agentId] = {
        agentId,
        buildingId,
        status: event.status === "failed" ? "error" : "working",
        message: event.message,
        highlight: true,
      };

      if (
        agentId !== "orchestrator" &&
        states.orchestrator.status === "walking" &&
        states.orchestrator.buildingId === buildingId
      ) {
        states.orchestrator = {
          ...states.orchestrator,
          buildingId,
          status: "working",
          message: `Overseeing ${event.agentName ?? agentId}.`,
          highlight: true,
        };
      }
    }

    if (event.type === "tool_call") {
      states[agentId] = {
        ...states[agentId],
        buildingId,
        status: "working",
        message: speechLineFromEvent(event),
        highlight: true,
      };
    }

    if (event.type === "agent_handoff") {
      states[agentId] = {
        ...states[agentId],
        buildingId,
        status: "walking",
        message: speechLineFromEvent(event),
        highlight: true,
      };
    }

    if (event.type === "agent_message" || event.type === "agent_finding") {
      states[agentId] = {
        ...states[agentId],
        status: "working",
        message: speechLineFromEvent(event),
        highlight: true,
      };
    }

    if (event.type === "agent_completed") {
      states[agentId] = {
        ...states[agentId],
        buildingId,
        status: "completed",
        message: event.message,
        highlight: true,
      };
    }

    if (event.type === "agent_failed") {
      states[agentId] = {
        ...states[agentId],
        buildingId,
        status: "error",
        message: event.message,
        highlight: true,
      };
    }

    if (event.type === "clarification_required") {
      states[agentId] = {
        ...states[agentId],
        status: "needs-attention",
        message: event.message,
        highlight: true,
      };
    }
  }

  if (isReviewSessionSettled(events)) {
    for (const agentId of AGENT_IDS) {
      if (
        agentId === "report_composer" &&
        events.some((e) => e.type === "final_report_ready")
      ) {
        states[agentId] = {
          ...states[agentId],
          buildingId: "solution_gallery",
          status: "completed",
          highlight: false,
          message: "Final report ready",
        };
        continue;
      }
      states[agentId] = {
        ...states[agentId],
        status: "idle",
        highlight: false,
        message: undefined,
      };
    }
  }

  return states;
}

export function avatarWorldPosition(
  state: AvatarState,
): [number, number, number] {
  const slot = BUILDING_SLOTS[state.buildingId];
  const offset = AGENT_OFFSETS[state.agentId] ?? [0, 0];
  return [slot.entrance[0] + offset[0], 0, slot.entrance[2] + offset[1]];
}