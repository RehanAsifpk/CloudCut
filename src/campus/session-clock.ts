import type { CloudCutEvent } from "@/src/types";

/** Synthetic ms between event sequence ids (chunked reviews ignore server timestamp gaps). */
export const CAMPUS_EVENT_SPACING_MS = 1_400;

export function simulatedEventOffsetMs(event: CloudCutEvent): number {
  return Math.max(0, event.sequence) * CAMPUS_EVENT_SPACING_MS;
}

export function maxEventTimelineMs(events: CloudCutEvent[]): number {
  if (events.length === 0) {
    return 0;
  }
  let maxSeq = 0;
  for (const event of events) {
    maxSeq = Math.max(maxSeq, event.sequence);
  }
  return maxSeq * CAMPUS_EVENT_SPACING_MS;
}

/** Locomotion clock = anchored segment start + real-time advance (see campus-locomotion-context). */
export function campusSimulationTimeMs(
  anchorMs: number,
  liveAdvanceMs = 0,
): number {
  return Math.max(0, anchorMs) + Math.max(0, liveAdvanceMs);
}

export function sessionStartMs(events: CloudCutEvent[]): number {
  if (events.length === 0) {
    return Date.now();
  }
  return new Date(events[0].timestamp).getTime();
}

export function eventOffsetMs(
  event: CloudCutEvent,
  sessionStart: number,
): number {
  return new Date(event.timestamp).getTime() - sessionStart;
}

const WALK_EVENT_TYPES = new Set<CloudCutEvent["type"]>([
  "agent_handoff",
  "agent_started",
]);

/** Earliest walk-related event among newly appended chunk (for sim anchor). */
export function locomotionAnchorForNewEvents(
  events: CloudCutEvent[],
  previousCount: number,
): number | null {
  let minStart: number | null = null;
  const startIndex = Math.max(0, Math.min(previousCount, events.length));
  for (let i = startIndex; i < events.length; i++) {
    const event = events[i];
    if (
      !event.agentId ||
      !WALK_EVENT_TYPES.has(event.type) ||
      event.agentId === "optimization_critic"
    ) {
      continue;
    }
    const offset = simulatedEventOffsetMs(event);
    if (minStart === null || offset < minStart) {
      minStart = offset;
    }
  }
  return minStart;
}