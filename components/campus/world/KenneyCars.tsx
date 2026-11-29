"use client";

import { useKenneyGltf } from "@/src/campus/kenney-gltf";
import { useMemo } from "react";

import { KENNEY_BASE } from "@/src/campus/kenney-models";

import { prepareKenneyScene } from "./kenney-scenes";

/** Two parked cars on road spurs — away from building footprints. */
const CARS: {
  file: string;
  pos: [number, number, number];
  rot: number;
  scale: number;
}[] = [
  {
    file: `${KENNEY_BASE}/cars/taxi.glb`,
    pos: [0.85, 0.06, 5.8],
    rot: Math.PI,
    scale: 1.08,
  },
  {
    file: `${KENNEY_BASE}/cars/sedan.glb`,
    pos: [-5.5, 0.06, 0.65],
    rot: Math.PI / 2,
    scale: 1.06,
  },
];

function KenneyCar({ file, pos, rot, scale }: (typeof CARS)[0]) {
  const { scene } = useKenneyGltf(file);
  const model = useMemo(() => prepareKenneyScene(scene), [scene]);
  return (
    <group position={pos} rotation={[0, rot, 0]} scale={scale}>
      <primitive object={model.clone(true)} />
    </group>
  );
}

export function KenneyCars() {
  return (
    <group>
      {CARS.map((c, i) => (
        <KenneyCar key={i} {...c} />
      ))}
    </group>
  );
}