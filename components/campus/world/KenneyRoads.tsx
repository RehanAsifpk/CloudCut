"use client";

import { useKenneyGltf } from "@/src/campus/kenney-gltf";
import { useMemo } from "react";

import { KENNEY_BASE } from "@/src/campus/kenney-models";

import { prepareKenneyScene } from "./kenney-scenes";

const STRAIGHT_SPOTS: {
  pos: [number, number, number];
  rot: number;
  scale: number;
}[] = [
  { pos: [0, 0, 4], rot: 0, scale: 2.6 },
  { pos: [0, 0, -4], rot: 0, scale: 2.55 },
  { pos: [0, 0, 7.5], rot: 0, scale: 2.3 },
  { pos: [-6.5, 0, 0.5], rot: Math.PI / 2, scale: 2.4 },
  { pos: [6.5, 0, 0.5], rot: Math.PI / 2, scale: 2.4 },
  { pos: [-6.5, 0, -5], rot: Math.PI / 2, scale: 2.2 },
  { pos: [6.5, 0, 5.5], rot: Math.PI / 2, scale: 2.2 },
  { pos: [-6.5, 0, 7], rot: Math.PI / 2, scale: 2.05 },
  { pos: [6.5, 0, -6], rot: Math.PI / 2, scale: 2.05 },
];

const BENDS: { pos: [number, number, number]; rot: number; scale: number }[] = [
  { pos: [-6.5, 0, 4], rot: 0, scale: 2.2 },
  { pos: [6.5, 0, -3.5], rot: Math.PI / 2, scale: 2.1 },
];

export function KenneyRoads() {
  const cross = useKenneyGltf(`${KENNEY_BASE}/roads/road-crossroad-path.glb`);
  const straight = useKenneyGltf(`${KENNEY_BASE}/roads/road-straight.glb`);
  const bend = useKenneyGltf(`${KENNEY_BASE}/roads/road-bend.glb`);

  const crossScene = useMemo(
    () => prepareKenneyScene(cross.scene, false, "road"),
    [cross.scene],
  );
  const straightScene = useMemo(
    () => prepareKenneyScene(straight.scene, false, "road"),
    [straight.scene],
  );
  const bendScene = useMemo(
    () => prepareKenneyScene(bend.scene, false, "road"),
    [bend.scene],
  );

  return (
    <group position={[0, 0.052, 0.5]}>
      <group scale={2.55}>
        <primitive object={crossScene.clone(true)} />
      </group>
      {STRAIGHT_SPOTS.map((s, i) => (
        <group
          key={`s-${i}`}
          position={s.pos}
          rotation={[0, s.rot, 0]}
          scale={s.scale}
        >
          <primitive object={straightScene.clone(true)} />
        </group>
      ))}
      {BENDS.map((s, i) => (
        <group
          key={`b-${i}`}
          position={s.pos}
          rotation={[0, s.rot, 0]}
          scale={s.scale}
        >
          <primitive object={bendScene.clone(true)} />
        </group>
      ))}
    </group>
  );
}