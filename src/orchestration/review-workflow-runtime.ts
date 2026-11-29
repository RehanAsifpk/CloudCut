import type { CloudCutEvent } from "@/src/types";

import { AGENT_BUILDINGS, AGENT_NAMES, type AgentId } from "./agents-metadata";
import { ReviewEventBus, type EmitEventInput } from "./event-bus";

export function createWorkflowRuntime(sessionId: string, startSequence: number) {
  const bus = new ReviewEventBus(sessionId, startSequence);
  const stepEvents: CloudCutEvent[] = [];

  const track = (event: CloudCutEvent) => {
    stepEvents.push(event);
  };

  bus.subscribe(track);

  const emit = (input: EmitEventInput) => bus.emit(input);

  type CampusBuilding = (typeof AGENT_BUILDINGS)[AgentId];

  const emitOrchestratorVisit = (buildingId: CampusBuilding, title: string, message: string) => {
    emit({
      type: "agent_handoff",
      agentId: "orchestrator",
      agentName: AGENT_NAMES.orchestrator,
      buildingId,
      title,
      message,
    });
  };

  const emitAgentStart = (agentId: AgentId, title: string, message: string) => {
    emit({
      type: "agent_started",
      agentId,
      agentName: AGENT_NAMES[agentId],
      buildingId: AGENT_BUILDINGS[agentId],
      status: "working",
      title,
      message,
    });
  };

  const emitAgentHandoff = (
    fromAgentId: AgentId,
    toAgentId: AgentId,
    title: string,
    message: string,
  ) => {
    emit({
      type: "agent_handoff",
      agentId: fromAgentId,
      agentName: AGENT_NAMES[fromAgentId],
      buildingId: AGENT_BUILDINGS[fromAgentId],
      title,
      message,
      data: { toAgentId },
    });
  };

  const emitAgentMessage = (
    agentId: AgentId,
    title: string,
    message: string,
    data?: Record<string, unknown>,
  ) => {
    emit({
      type: "agent_message",
      agentId,
      agentName: AGENT_NAMES[agentId],
      buildingId: AGENT_BUILDINGS[agentId],
      title,
      message,
      data,
    });
  };

  const emitAgentDone = (agentId: AgentId, title: string, message: string) => {
    emit({
      type: "agent_completed",
      agentId,
      agentName: AGENT_NAMES[agentId],
      buildingId: AGENT_BUILDINGS[agentId],
      status: "completed",
      title,
      message,
    });
  };

  return {
    bus,
    stepEvents,
    emit,
    emitOrchestratorVisit,
    emitAgentStart,
    emitAgentHandoff,
    emitAgentMessage,
    emitAgentDone,
  };
}

export type WorkflowRuntime = ReturnType<typeof createWorkflowRuntime>;