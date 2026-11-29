import type { CloudCutEvent } from "@/src/types";

/** Wall-clock ms elapsed since the first session event (for live campus simulation). */
export function campusSimulationTimeMs(events: CloudCutEvent[]): number {
  if (events.length === 0) {
    return 0;
  }
  const start = new Date(events[0].timestamp).getTime();
  return Math.max(0, Date.now() - start);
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