"use client";

import { PALETTE } from "@/src/campus/voxel-palette";

/** Always-visible asphalt grid under Kenney road tiles (sits above grass). */
export function CampusRoadBase() {
  const y = 0.046;

  return (
    <group position={[0, y, 0.5]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[0, 0, 0]}>
        <planeGeometry args={[2.85, 27]} />
        <meshStandardMaterial
          color={PALETTE.asphalt}
          roughness={0.94}
          metalness={0.05}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[29, 2.85]} />
        <meshStandardMaterial
          color={PALETTE.asphaltLight}
          roughness={0.94}
          metalness={0.05}
        />
      </mesh>
      {/* center intersection */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.001, 0]}>
        <planeGeometry args={[3.2, 3.2]} />
        <meshStandardMaterial color={PALETTE.asphalt} roughness={0.9} />
      </mesh>
      {/* dashed lane guides */}
      {[-8, -5, -2, 2, 5, 8].map((z) => (
        <mesh
          key={`dash-z-${z}`}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, 0.002, z]}
        >
          <planeGeometry args={[0.12, 1.1]} />
          <meshStandardMaterial color={PALETTE.roadDash} />
        </mesh>
      ))}
      {[-10, -7, -4, 0, 4, 7, 10].map((x) => (
        <mesh
          key={`dash-x-${x}`}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[x, 0.002, 0]}
        >
          <planeGeometry args={[1.1, 0.12]} />
          <meshStandardMaterial color={PALETTE.roadDash} />
        </mesh>
      ))}
      {/* sidewalk strips */}
      {[-1.55, 1.55].map((x) => (
        <mesh
          key={`sw-x-${x}`}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[x, 0.001, 0]}
        >
          <planeGeometry args={[0.55, 21]} />
          <meshStandardMaterial color={PALETTE.sidewalk} roughness={1} />
        </mesh>
      ))}
    </group>
  );
}