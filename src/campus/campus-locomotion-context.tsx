"use client";

import { useFrame } from "@react-three/fiber";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
  type RefObject,
} from "react";

import type { CampusAgentId } from "./buildings";
import { computeLocomotion, type LocomotionPose } from "./locomotion";
import {
  campusSimulationTimeMs,
  locomotionAnchorForNewEvents,
  maxEventTimelineMs,
} from "./session-clock";
import type { CloudCutEvent } from "@/src/types";

const LocomotionPosesContext = createContext<RefObject<
  Record<CampusAgentId, LocomotionPose>
> | null>(null);

export function useLocomotionPosesRef() {
  const ctx = useContext(LocomotionPosesContext);
  if (!ctx) {
    throw new Error(
      "useLocomotionPosesRef must be used inside CampusLocomotionProvider",
    );
  }
  return ctx;
}

type ProviderProps = {
  events: CloudCutEvent[];
  onLabelsSync?: (poses: Record<CampusAgentId, LocomotionPose>) => void;
  children: ReactNode;
};

/** Client-side locomotion clock (sequence-based; one walk per chunked API batch). */
export function CampusLocomotionProvider({
  events,
  onLabelsSync,
  children,
}: ProviderProps) {
  const posesRef = useRef(computeLocomotion(events, 0));
  const lastLabelSync = useRef(0);
  const liveAdvanceMs = useRef(0);
  const simAnchorMs = useRef(0);
  const prevEventCount = useRef(0);

  useEffect(() => {
    if (events.length === 0) {
      simAnchorMs.current = 0;
      liveAdvanceMs.current = 0;
      prevEventCount.current = 0;
      posesRef.current = computeLocomotion(events, 0);
      onLabelsSync?.(posesRef.current);
      return;
    }

    if (prevEventCount.current === 0 || events.length > prevEventCount.current) {
      const anchor = locomotionAnchorForNewEvents(events, prevEventCount.current);
      if (anchor !== null) {
        simAnchorMs.current = anchor;
        liveAdvanceMs.current = 0;
      } else if (prevEventCount.current === 0) {
        simAnchorMs.current = 0;
        liveAdvanceMs.current = 0;
      }
    }

    prevEventCount.current = events.length;
    const t = campusSimulationTimeMs(simAnchorMs.current, liveAdvanceMs.current);
    posesRef.current = computeLocomotion(events, t);
    onLabelsSync?.(posesRef.current);
  }, [events, onLabelsSync]);

  useFrame((state, delta) => {
    liveAdvanceMs.current += delta * 1000;
    const maxT = maxEventTimelineMs(events);
    const cap = maxT + 60_000;
    let timeMs = campusSimulationTimeMs(simAnchorMs.current, liveAdvanceMs.current);
    if (timeMs > cap) {
      liveAdvanceMs.current = cap - simAnchorMs.current;
      timeMs = cap;
    }
    posesRef.current = computeLocomotion(events, timeMs);
    if (
      onLabelsSync &&
      state.clock.elapsedTime - lastLabelSync.current > 0.2
    ) {
      lastLabelSync.current = state.clock.elapsedTime;
      onLabelsSync(posesRef.current);
    }
  });

  return (
    <LocomotionPosesContext.Provider value={posesRef}>
      {children}
    </LocomotionPosesContext.Provider>
  );
}