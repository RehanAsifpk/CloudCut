import { randomUUID } from "node:crypto";

import type { CloudCutEvent, CloudCutEventType } from "@/src/types";

export type EmitEventInput = {
  type: CloudCutEventType;
  title: string;
  message: string;
  agentId?: string;
  agentName?: string;
  buildingId?: string;
  status?: CloudCutEvent["status"];
  data?: Record<string, unknown>;
};

export class ReviewEventBus {
  private sequence = 0;
  readonly events: CloudCutEvent[] = [];
  private readonly listeners = new Set<(event: CloudCutEvent) => void>();

  constructor(readonly sessionId: string, startSequence = 0) {
    this.sequence = Math.max(0, startSequence);
  }

  get nextSequence(): number {
    return this.sequence;
  }

  subscribe(listener: (event: CloudCutEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(input: EmitEventInput): CloudCutEvent {
    const event: CloudCutEvent = {
      eventId: `evt-${randomUUID()}`,
      sessionId: this.sessionId,
      sequence: this.sequence++,
      timestamp: new Date().toISOString(),
      type: input.type,
      agentId: input.agentId,
      agentName: input.agentName,
      buildingId: input.buildingId,
      status: input.status,
      title: input.title,
      message: input.message,
      data: input.data,
    };
    this.events.push(event);
    for (const listener of this.listeners) {
      listener(event);
    }
    return event;
  }
}