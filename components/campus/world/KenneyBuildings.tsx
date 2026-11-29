"use client";

import { memo } from "react";

import type { CampusBuildingId } from "@/src/campus/buildings";
import { CAMPUS_BUILDINGS } from "@/src/campus/buildings";
import { FILLER_MODELS } from "@/src/campus/kenney-models";

import { KenneyBuilding, KenneyFiller } from "./KenneyBuilding";

export const KenneyBuildings = memo(function KenneyBuildings({
  activeBuildings,
  selectedBuildingId,
  onSelectBuilding,
}: {
  activeBuildings: Set<CampusBuildingId>;
  selectedBuildingId?: CampusBuildingId;
  onSelectBuilding?: (id: CampusBuildingId) => void;
}) {
  const ids = Object.keys(CAMPUS_BUILDINGS) as CampusBuildingId[];

  return (
    <group>
      {FILLER_MODELS.map((f, i) => (
        <KenneyFiller key={`fill-${i}`} {...f} />
      ))}
      {ids.map((id) => (
        <KenneyBuilding
          key={id}
          buildingId={id}
          active={activeBuildings.has(id)}
          selected={selectedBuildingId === id}
          onSelect={() => onSelectBuilding?.(id)}
        />
      ))}
    </group>
  );
});