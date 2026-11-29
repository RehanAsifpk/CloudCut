"use client";

import { Outlines } from "@react-three/drei";

import { PALETTE } from "@/src/campus/voxel-palette";

const PARKS: [number, number][] = [
  [-3.2, 3.5],
  [3.2, 3.2],
  [-3.5, -3.8],
  [3.5, -3.2],
  [-9, 0],
  [9, 0],
];

/** Trees along sidewalks and campus edge */
const STREET_TREES: [number, number, number][] = [
  [-1.85, 0, 9.5],
  [1.85, 0, 9.8],
  [-1.85, 0, -8.5],
  [1.85, 0, -8.2],
  [-8.2, 0, 6.2],
  [-8.2, 0, 2.2],
  [-8.2, 0, -5.5],
  [8.2, 0, 6],
  [8.2, 0, 2],
  [8.2, 0, -5],
  [-11, 0, 8],
  [11, 0, 8],
  [-11, 0, -9],
  [11, 0, -9],
];

function VoxelTree({
  x,
  y = 0,
  z,
}: {
  x: number;
  y?: number;
  z: number;
}) {
  return (
    <group position={[x, y, z]}>
      <mesh position={[0, 0.35, 0]} castShadow>
        <boxGeometry args={[0.18, 0.5, 0.18]} />
        <meshStandardMaterial color="#6b4f2a" />
      </mesh>
      <mesh position={[0, 0.85, 0]} castShadow>
        <boxGeometry args={[0.65, 0.65, 0.65]} />
        <meshStandardMaterial color={PALETTE.grassDark} />
        <Outlines thickness={1} color="#14532d" />
      </mesh>
      <mesh position={[0, 1.2, 0]} castShadow>
        <boxGeometry args={[0.45, 0.45, 0.45]} />
        <meshStandardMaterial color={PALETTE.grass} />
        <Outlines thickness={1} color="#14532d" />
      </mesh>
    </group>
  );
}

function ParkTile({ x, z }: { x: number; z: number }) {
  return (
    <group position={[x, 0, z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]}>
        <planeGeometry args={[1.4, 1.4]} />
        <meshStandardMaterial color={PALETTE.grass} roughness={1} />
      </mesh>
      <VoxelTree x={0} z={0} />
    </group>
  );
}

export function CityProps() {
  return (
    <group position={[0, 0, 0.5]}>
      {PARKS.map(([x, z], i) => (
        <ParkTile key={`p-${i}`} x={x} z={z} />
      ))}
      {STREET_TREES.map(([x, y, z], i) => (
        <VoxelTree key={`t-${i}`} x={x} y={y} z={z} />
      ))}
    </group>
  );
}