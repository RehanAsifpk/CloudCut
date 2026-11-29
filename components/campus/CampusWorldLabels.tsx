"use client";

import { Html } from "@react-three/drei";
import { useMemo, type RefObject } from "react";

import { CAMPUS_BUILDINGS, type CampusBuildingId } from "@/src/campus/buildings";
import { buildingLabelPosition } from "@/src/campus/city-layout";
import type { LocomotionPose } from "@/src/campus/locomotion";
import { AGENT_NAMES } from "@/src/orchestration/agents-metadata";
import type { CampusAgentId } from "@/src/campus/buildings";
import { BUILDING_ICONS } from "@/src/campus/voxel-palette";

type Props = {
  labelPortal?: RefObject<HTMLElement>;
  activeBuildings: Set<CampusBuildingId>;
  poses: Record<CampusAgentId, LocomotionPose>;
  selectedAgentId?: string;
  onSelectBuilding?: (id: CampusBuildingId) => void;
  onSelectAgent?: (id: CampusAgentId) => void;
};

const LABEL_LAYER = "cloudcut-campus-label-layer";

function BuildingLabel({
  id,
  active,
  showActiveBadge,
  onSelect,
  portal,
}: {
  id: CampusBuildingId;
  active: boolean;
  showActiveBadge?: boolean;
  onSelect?: () => void;
  portal?: RefObject<HTMLElement>;
}) {
  const pos = buildingLabelPosition(id);
  return (
    <Html
      position={pos}
      center
      distanceFactor={16}
      zIndexRange={[50, 0]}
      transform
      sprite
      portal={portal}
      wrapperClass={LABEL_LAYER}
      style={{ pointerEvents: "none" }}
    >
      <button
        type="button"
        className="pointer-events-auto whitespace-nowrap rounded-2xl border border-white/15 px-3 py-1.5 text-[11px] font-semibold text-white shadow-lg backdrop-blur-md transition hover:scale-[1.03]"
        style={{
          background: "rgba(30,41,59,0.92)",
          borderColor: active ? "#38bdf8" : "rgba(255,255,255,0.12)",
        }}
        onClick={(e) => {
          e.stopPropagation();
          onSelect?.();
        }}
      >
        {BUILDING_ICONS[id]} {CAMPUS_BUILDINGS[id].label}
        {active && showActiveBadge !== false ? (
          <span className="ml-1 text-sky-300">· Active</span>
        ) : active ? (
          <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-sky-400" />
        ) : null}
      </button>
    </Html>
  );
}

function AgentLabel({
  agentId,
  pose,
  selected,
  onSelect,
  portal,
}: {
  agentId: CampusAgentId;
  pose: LocomotionPose;
  selected?: boolean;
  onSelect?: () => void;
  portal?: RefObject<HTMLElement>;
}) {
  const visible =
    selected ||
    ((pose.status === "working" || pose.status === "walking") && pose.highlight);

  if (!visible) {
    return null;
  }

  return (
    <Html
      position={[pose.position[0], 1.35, pose.position[2]]}
      center
      distanceFactor={16}
      zIndexRange={[40, 0]}
      transform
      sprite
      portal={portal}
      wrapperClass={LABEL_LAYER}
      style={{ pointerEvents: "none" }}
    >
      <div className="flex max-w-[11rem] flex-col items-center gap-1">
        <button
          type="button"
          className="pointer-events-auto rounded-lg border px-2 py-0.5 text-[10px] font-medium text-white shadow-md backdrop-blur-sm"
          style={{
            borderColor: pose.highlight ? "#fbbf24" : "#64748b",
            background: "rgba(15,23,42,0.9)",
          }}
          onClick={(e) => {
            e.stopPropagation();
            onSelect?.();
          }}
        >
          {AGENT_NAMES[agentId]} · {pose.status}
        </button>
        {pose.speech && (selected || pose.status === "working") ? (
          <p
            className={`campus-speech-bubble pointer-events-none relative max-w-[10.5rem] rounded-lg border border-sky-400/40 bg-slate-950/95 px-2 py-1 text-[9px] leading-snug text-sky-100 shadow-lg ${
              selected ? "line-clamp-3" : "line-clamp-2"
            }`}
            title={pose.speech}
          >
            {pose.speech}
          </p>
        ) : null}
      </div>
    </Html>
  );
}

export function CampusWorldLabels({
  labelPortal,
  activeBuildings,
  poses,
  selectedAgentId,
  onSelectBuilding,
  onSelectAgent,
}: Props) {
  const buildingIds = Object.keys(CAMPUS_BUILDINGS) as CampusBuildingId[];
  const agentIds = Object.keys(poses) as CampusAgentId[];

  const manyActive = activeBuildings.size > 2;

  const visibleAgentIds = useMemo(() => {
    const working = agentIds.filter((id) => {
      const pose = poses[id];
      return (
        pose.highlight &&
        (pose.status === "working" || pose.status === "walking")
      );
    });
    if (selectedAgentId && agentIds.includes(selectedAgentId as CampusAgentId)) {
      const rest = working.filter((id) => id !== selectedAgentId).slice(0, 2);
      return [selectedAgentId as CampusAgentId, ...rest];
    }
    return working.slice(0, 2);
  }, [agentIds, poses, selectedAgentId]);

  return (
    <group>
      {buildingIds.map((id) => (
        <BuildingLabel
          key={`label-b-${id}`}
          id={id}
          active={activeBuildings.has(id)}
          showActiveBadge={!manyActive}
          portal={labelPortal}
          onSelect={() => onSelectBuilding?.(id)}
        />
      ))}
      {visibleAgentIds.map((agentId) => (
        <AgentLabel
          key={`label-a-${agentId}`}
          agentId={agentId}
          pose={poses[agentId]}
          selected={selectedAgentId === agentId}
          portal={labelPortal}
          onSelect={() => onSelectAgent?.(agentId)}
        />
      ))}
    </group>
  );
}