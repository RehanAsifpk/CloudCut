"use client";

import { useMemo } from "react";

import { PALETTE } from "@/src/campus/voxel-palette";

import { createGrassTexture } from "./city-textures";

export function CityIsland() {
  const grass = useMemo(() => createGrassTexture(), []);

  return (
    <group>
      <mesh position={[0, -0.35, 0]} receiveShadow>
        <boxGeometry args={[32, 0.7, 28]} />
        <meshStandardMaterial color={PALETTE.islandEdge} roughness={0.9} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow>
        <planeGeometry args={[31, 27]} />
        <meshStandardMaterial
          map={grass}
          color="#ffffff"
          roughness={0.95}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <planeGeometry args={[29.5, 25.5]} />
        <meshStandardMaterial color={PALETTE.island} roughness={0.92} />
      </mesh>
    </group>
  );
}

export function CityVoid() {
  return (
    <>
      <color attach="background" args={[PALETTE.void]} />
      <fog attach="fog" args={[PALETTE.void, 45, 95]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.2, 0]}>
        <circleGeometry args={[55, 48]} />
        <meshBasicMaterial color={PALETTE.voidDeep} />
      </mesh>
      <mesh position={[0, -0.85, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[14, 32]} />
        <meshBasicMaterial
          color="#000000"
          transparent
          opacity={0.35}
        />
      </mesh>
    </>
  );
}