"use client";

import { useKenneyGltf } from "@/src/campus/kenney-gltf";
import { useFrame } from "@react-three/fiber";
import { memo, useMemo, useRef } from "react";
import type { Group } from "three";

import type { CampusBuildingId } from "@/src/campus/buildings";
import { BUILDING_SLOTS } from "@/src/campus/city-layout";
import { BUILDING_MODELS } from "@/src/campus/kenney-models";
import { PALETTE } from "@/src/campus/voxel-palette";

import { prepareKenneyScene } from "./kenney-scenes";

type Props = {
  buildingId: CampusBuildingId;
  active?: boolean;
  selected?: boolean;
  onSelect?: () => void;
};

export const KenneyBuilding = memo(function KenneyBuilding({
  buildingId,
  active,
  selected,
  onSelect,
}: Props) {
  const root = useRef<Group>(null);
  const config = BUILDING_MODELS[buildingId];
  const { scene } = useKenneyGltf(config.file);
  const slot = BUILDING_SLOTS[buildingId];
  const [x, y, z] = slot.position;

  const model = useMemo(
    () => prepareKenneyScene(scene, active),
    [scene, active],
  );

  useFrame((state) => {
    const g = root.current;
    if (!g) {
      return;
    }
    if (active) {
      g.position.y = y + Math.sin(state.clock.elapsedTime * 1.5) * 0.01;
    } else {
      g.position.y = y;
    }
  });

  return (
    <group
      ref={root}
      position={[x, (config.offsetY ?? 0) + y, z]}
      rotation={[0, config.rotationY ?? 0, 0]}
      scale={config.scale}
      onClick={(e) => {
        e.stopPropagation();
        onSelect?.();
      }}
    >
      {selected ? (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <ringGeometry args={[1.35, 1.65, 32]} />
          <meshBasicMaterial color={PALETTE.accentYellow} transparent opacity={0.75} />
        </mesh>
      ) : null}
      <primitive object={model} />
      <mesh visible={false} position={[0, 1.2, 0]}>
        <boxGeometry args={[2.2, 2.5, 2.2]} />
      </mesh>
    </group>
  );
});

type FillerProps = {
  file: string;
  position: [number, number, number];
  scale: number;
  rotationY?: number;
};

export const KenneyFiller = memo(function KenneyFiller({
  file,
  position,
  scale,
  rotationY = 0,
}: FillerProps) {
  const { scene } = useKenneyGltf(file);
  const model = useMemo(() => prepareKenneyScene(scene), [scene]);
  return (
    <group position={position} scale={scale} rotation={[0, rotationY, 0]}>
      <primitive object={model} />
    </group>
  );
});