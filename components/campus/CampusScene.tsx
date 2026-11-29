"use client";

import { ContactShadows } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import {
  Suspense,
  useCallback,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";

import { isReviewSessionSettled } from "@/lib/session-settled";
import { AgentCharacter } from "@/components/campus/AgentCharacter";
import { CampusArtifactsLayer } from "@/components/campus/CampusArtifacts";
import { RevisionBanner } from "@/components/campus/RevisionBanner";
import {
  CAMPUS_CAMERA_DEFAULT,
  CampusCameraInit,
  CampusCameraRig,
} from "@/components/campus/CampusCameraRig";
import { CampusHud } from "@/components/campus/CampusHud";
import { CampusWorldLabels } from "@/components/campus/CampusWorldLabels";
import { CampusZoomDock } from "@/components/campus/CampusZoomDock";
import { KenneyBuildings } from "@/components/campus/world/KenneyBuildings";
import { KenneyCars } from "@/components/campus/world/KenneyCars";
import { CampusRoadBase } from "@/components/campus/world/CampusRoadBase";
import { CampusStreetLights } from "@/components/campus/world/CampusStreetLights";
import { KenneyRoads } from "@/components/campus/world/KenneyRoads";
import { CityIsland, CityVoid } from "@/components/campus/world/CityIsland";
import { CityProps } from "@/components/campus/world/CityProps";
import { preloadKenneyGltf } from "@/src/campus/kenney-gltf";
import { KENNEY_PRELOAD } from "@/src/campus/kenney-models";
import type { CampusBuildingId } from "@/src/campus/buildings";
import { AGENT_IDS } from "@/src/campus/buildings";
import { deriveCampusArtifacts } from "@/src/campus/campus-artifacts";
import { CampusLocomotionProvider } from "@/src/campus/campus-locomotion-context";
import { BUILDING_SLOTS, type Vec3 } from "@/src/campus/city-layout";
import { AGENT_BUILDINGS, type AgentId } from "@/src/orchestration/agents-metadata";
import {
  computeLocomotion,
} from "@/src/campus/locomotion";
import {
  deriveAvatarStates,
  type AvatarState,
} from "@/src/campus/derive-avatar-states";
import type { CloudCutEvent } from "@/src/types";

type Props = {
  labelPortal?: RefObject<HTMLElement>;
  events: CloudCutEvent[];
  selectedAgentId?: string;
  selectedBuildingId?: CampusBuildingId;
  onSelectAgent?: (agentId: string) => void;
  onSelectBuilding?: (buildingId: CampusBuildingId) => void;
  onOpenReport?: () => void;
  layout?: "hero" | "compact" | "fullscreen";
  zoom: number;
  resetToken: number;
  onZoomFromControls: (zoom: number) => void;
  follow?: boolean;
};

function focusBuildingFromEvents(events: CloudCutEvent[]): CampusBuildingId | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.type === "final_report_ready") return "solution_gallery";
    if (e.type === "session_failed") return null;
    const to = e.data?.toAgentId;
    if (e.type === "agent_handoff" && typeof to === "string" && to in AGENT_BUILDINGS) {
      return AGENT_BUILDINGS[to as AgentId];
    }
    if (e.agentId !== "orchestrator" && e.buildingId && e.buildingId in BUILDING_SLOTS) {
      return e.buildingId as CampusBuildingId;
    }
  }
  return null;
}

function CampusWorld(props: Props) {
  const { events, zoom, resetToken, onZoomFromControls, follow, onOpenReport, ...rest } = props;
  const artifacts = useMemo(() => deriveCampusArtifacts(events), [events]);
  const live = useMemo(() => !isReviewSessionSettled(events), [events]);
  const focusBuilding = useMemo(() => focusBuildingFromEvents(events), [events]);
  const followTarget = useMemo<Vec3 | null>(() => {
    if (!follow || !focusBuilding) return null;
    const p = BUILDING_SLOTS[focusBuilding].position;
    return [p[0], 0, p[2]];
  }, [follow, focusBuilding]);
  const [labelPoses, setLabelPoses] = useState(() =>
    computeLocomotion(events, 0),
  );
  const syncLabelPoses = useCallback(
    (poses: ReturnType<typeof computeLocomotion>) => setLabelPoses(poses),
    [],
  );
  const avatars = useMemo(() => deriveAvatarStates(events), [events]);
  const activeBuildings = useMemo(() => {
    const settled = events.some(
      (e) =>
        e.type === "session_completed" ||
        e.type === "final_report_ready" ||
        e.type === "session_failed",
    );
    if (settled) {
      if (events.some((e) => e.type === "final_report_ready")) {
        return new Set<CampusBuildingId>(["solution_gallery"]);
      }
      return new Set<CampusBuildingId>();
    }
    const set = new Set<CampusBuildingId>();
    for (const state of Object.values(avatars) as AvatarState[]) {
      if (
        state.status === "working" ||
        state.status === "walking" ||
        (state.status === "needs-attention" && state.highlight)
      ) {
        set.add(state.buildingId);
      }
    }
    return set;
  }, [avatars, events]);

  return (
    <>
      <CampusCameraInit />
      <CityVoid />
      <hemisphereLight intensity={0.62} color="#dbeafe" groundColor="#334155" />
      <ambientLight intensity={0.42} color="#f8fafc" />
      <directionalLight
        position={[6, 42, 10]}
        intensity={1.2}
        color="#fff7ed"
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-far={55}
        shadow-camera-left={-28}
        shadow-camera-right={28}
        shadow-camera-top={28}
        shadow-camera-bottom={-28}
      />
      <CampusLocomotionProvider
        events={events}
        onLabelsSync={syncLabelPoses}
      >
        <CityIsland />
        <CampusRoadBase />
        <KenneyRoads />
        <CampusStreetLights />
        <CityProps />
        <KenneyCars />
        <KenneyBuildings
          activeBuildings={activeBuildings}
          selectedBuildingId={rest.selectedBuildingId}
          onSelectBuilding={rest.onSelectBuilding}
        />
        {AGENT_IDS.map((agentId) => (
          <AgentCharacter
            key={agentId}
            agentId={agentId}
            selected={rest.selectedAgentId === agentId}
            onSelect={() => rest.onSelectAgent?.(agentId)}
          />
        ))}
        <CampusWorldLabels
          labelPortal={rest.labelPortal}
          activeBuildings={activeBuildings}
          poses={labelPoses}
          selectedAgentId={rest.selectedAgentId}
          onSelectBuilding={rest.onSelectBuilding}
          onSelectAgent={(id) => rest.onSelectAgent?.(id)}
        />
        <CampusArtifactsLayer
          events={events}
          artifacts={artifacts}
          activeBuildings={activeBuildings}
          live={live}
          portal={rest.labelPortal}
          onOpenReport={onOpenReport}
        />
        <ContactShadows
          position={[0, 0.03, 0]}
          opacity={0.48}
          scale={30}
          blur={2.4}
          far={18}
        />
        <CampusCameraRig
          zoom={zoom}
          resetToken={resetToken}
          onZoomFromControls={onZoomFromControls}
          followTarget={followTarget}
        />
      </CampusLocomotionProvider>
    </>
  );
}

function CampusLoading() {
  return (
    <mesh>
      <boxGeometry args={[0.01, 0.01, 0.01]} />
      <meshBasicMaterial visible={false} />
    </mesh>
  );
}

/** Safe bands so HUD / zoom dock never cover the 3D city at max zoom */
export const CAMPUS_CANVAS_INSET =
  "absolute inset-x-0 top-[3.25rem] bottom-[3.25rem] z-0";

export const CAMPUS_CANVAS_INSET_FULLSCREEN =
  "absolute inset-0 top-9 bottom-11 z-0 sm:top-10 sm:bottom-12";

const VIEWPORT_HERO =
  "relative h-[clamp(34rem,74vh,58rem)] min-h-[500px] w-full overflow-hidden bg-[#0a1628]";

const VIEWPORT_FULLSCREEN =
  "relative h-full min-h-[420px] w-full overflow-hidden bg-[#0a1628]";

for (const url of KENNEY_PRELOAD) {
  preloadKenneyGltf(url);
}

export type CampusSceneProps = Omit<
  Props,
  "zoom" | "resetToken" | "onZoomFromControls" | "follow"
>;

export function CampusScene({
  layout = "hero",
  events,
  ...props
}: CampusSceneProps) {
  const avatars = useMemo(() => deriveAvatarStates(events), [events]);
  const sessionSettled = useMemo(() => isReviewSessionSettled(events), [events]);
  const [zoom, setZoom] = useState(CAMPUS_CAMERA_DEFAULT.zoom);
  const [resetToken, setResetToken] = useState(0);
  const [follow, setFollow] = useState(true);
  const labelPortalRef = useRef<HTMLDivElement>(null);
  const revision = useMemo(() => deriveCampusArtifacts(events).revision, [events]);

  const frameClass =
    layout === "fullscreen"
      ? `${VIEWPORT_FULLSCREEN} absolute inset-0`
      : layout === "hero"
        ? VIEWPORT_HERO
        : `${VIEWPORT_HERO} max-h-[48vh]`;

  const canvasInset =
    layout === "fullscreen" ? CAMPUS_CANVAS_INSET_FULLSCREEN : CAMPUS_CANVAS_INSET;

  return (
    <div className={frameClass}>
      <CampusHud
        events={events}
        avatars={avatars}
        sessionSettled={sessionSettled}
      />
      {revision ? (
        <RevisionBanner key={revision.sequence} revision={revision} live={!sessionSettled} />
      ) : null}
      <div
        ref={labelPortalRef}
        className={`cloudcut-campus-label-host pointer-events-none ${canvasInset} z-[2]`}
        aria-hidden
      />
      <div className={`campus-canvas-host ${canvasInset}`}>
        <Canvas
          className="!h-full !w-full touch-none"
          resize={{ scroll: false, debounce: { scroll: 50, resize: 0 } }}
          shadows
          orthographic
          gl={{ antialias: true, alpha: false, powerPreference: "high-performance" }}
          dpr={[1, 1.5]}
          style={{ background: "#0a1628" }}
        >
          <Suspense fallback={<CampusLoading />}>
            <CampusWorld
              labelPortal={labelPortalRef as RefObject<HTMLElement>}
              events={events}
              {...props}
              zoom={zoom}
              resetToken={resetToken}
              onZoomFromControls={setZoom}
              follow={follow}
            />
          </Suspense>
        </Canvas>
      </div>
      <CampusZoomDock
        zoom={zoom}
        onZoom={(z) => setZoom(z)}
        onReset={() => {
          setZoom(CAMPUS_CAMERA_DEFAULT.zoom);
          setResetToken((t) => t + 1);
          setFollow(false);
        }}
        follow={follow}
        onToggleFollow={() => setFollow((f) => !f)}
      />
    </div>
  );
}