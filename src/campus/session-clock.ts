import type { CloudCutEvent } from "@/src/types";

/**
 * Furthest point on the session timeline implied by event timestamps.
 * Used with client-side `liveAdvanceMs` so walks animate after chunked steps
 * (wall-clock gaps would otherwise complete paths before the user sees them).
 */
export function maxEventTimelineMs(events: CloudCutEvent[]): number {
  if (events.length === 0) {
    return 0;
  }
  const sessionStart = sessionStartMs(events);
  let max = 0;
  for (const event of events) {
    max = Math.max(max, eventOffsetMs(event, sessionStart));
  }
  return max;
}

/** Timeline position for campus locomotion (`maxEventTimelineMs` + live advance). */
export function campusSimulationTimeMs(
  events: CloudCutEvent[],
  liveAdvanceMs = 0,
): number {
  return maxEventTimelineMs(events) + Math.max(0, liveAdvanceMs);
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