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
import { campusSimulationTimeMs, maxEventTimelineMs } from "./session-clock";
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

/** Live wall-clock simulation tied to session event timestamps. */
export function CampusLocomotionProvider({
  events,
  onLabelsSync,
  children,
}: ProviderProps) {
  const posesRef = useRef(computeLocomotion(events, 0));
  const lastLabelSync = useRef(0);
  const liveAdvanceMs = useRef(0);

  useEffect(() => {
    liveAdvanceMs.current = 0;
    const t = campusSimulationTimeMs(events, 0);
    posesRef.current = computeLocomotion(events, t);
    onLabelsSync?.(posesRef.current);
  }, [events, onLabelsSync]);

  useFrame((state, delta) => {
    liveAdvanceMs.current += delta * 1000;
    // Stop advancing long after the last event (idle between chunked steps).
    const cap = maxEventTimelineMs(events) + 45_000;
    if (campusSimulationTimeMs(events, liveAdvanceMs.current) > cap) {
      liveAdvanceMs.current = cap - maxEventTimelineMs(events);
    }
    const timeMs = campusSimulationTimeMs(events, liveAdvanceMs.current);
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