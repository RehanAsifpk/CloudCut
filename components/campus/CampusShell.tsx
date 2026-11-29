"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";

import type { CampusBuildingId } from "@/src/campus/buildings";
import type { CloudCutEvent } from "@/src/types";

import { CampusFallback } from "./CampusFallback";

const CampusScene = dynamic(
  () =>
    import("./CampusScene").then((mod) => ({ default: mod.CampusScene })),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full min-h-[420px] w-full items-center justify-center bg-[#0a2463] text-sm text-slate-400">
        Loading campus…
      </div>
    ),
  },
);

type Props = {
  events: CloudCutEvent[];
  selectedAgentId?: string;
  onSelectAgent?: (agentId: string) => void;
  selectedBuildingId?: CampusBuildingId;
  onSelectBuilding?: (buildingId: CampusBuildingId) => void;
  onOpenReport?: () => void;
  forceFallback?: boolean;
  layout?: "hero" | "compact" | "fullscreen";
};

let webglSupport: boolean | undefined;

function detectWebGL(): boolean {
  if (webglSupport !== undefined) {
    return webglSupport;
  }
  try {
    const canvas = document.createElement("canvas");
    webglSupport = !!(
      canvas.getContext("webgl") || canvas.getContext("experimental-webgl")
    );
  } catch {
    webglSupport = false;
  }
  return webglSupport;
}

const noopSubscribe = () => () => {};

export function CampusShell({
  events,
  selectedAgentId,
  onSelectAgent,
  selectedBuildingId,
  onSelectBuilding,
  onOpenReport,
  forceFallback,
  layout = "hero",
}: Props) {
  const webgl = useSyncExternalStore(noopSubscribe, detectWebGL, () => true);

  if (forceFallback || !webgl) {
    return (
      <CampusFallback
        layout={layout}
        events={events}
        selectedAgentId={selectedAgentId}
        onSelectAgent={onSelectAgent}
      />
    );
  }

  return (
    <CampusScene
      layout={layout}
      events={events}
      selectedAgentId={selectedAgentId}
      selectedBuildingId={selectedBuildingId}
      onSelectAgent={onSelectAgent}
      onSelectBuilding={onSelectBuilding}
      onOpenReport={onOpenReport}
    />
  );
}
