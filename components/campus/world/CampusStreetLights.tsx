"use client";

const POSTS: [number, number, number][] = [
  [-1.85, 0, -6.5],
  [-1.85, 0, -3.2],
  [-1.85, 0, 0.2],
  [-1.85, 0, 3.5],
  [-1.85, 0, 6.8],
  [1.85, 0, -6.2],
  [1.85, 0, -2.8],
  [1.85, 0, 0.5],
  [1.85, 0, 4],
  [1.85, 0, 7.2],
  [-7.5, 0, 2.45],
  [-5, 0, 2.45],
  [5, 0, 2.45],
  [7.5, 0, 2.45],
  [-7.5, 0, -0.55],
  [7.5, 0, -0.55],
];

function StreetLight({ x, y, z }: { x: number; y: number; z: number }) {
  return (
    <group position={[x, y, z]}>
      <mesh position={[0, 0.55, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.045, 1.1, 6]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.55} roughness={0.35} />
      </mesh>
      <mesh position={[0.22, 1.05, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.02, 0.02, 0.42, 4]} />
        <meshStandardMaterial color="#64748b" metalness={0.5} />
      </mesh>
      <mesh position={[0.42, 1.02, 0]}>
        <sphereGeometry args={[0.09, 8, 8]} />
        <meshStandardMaterial
          color="#fef3c7"
          emissive="#fbbf24"
          emissiveIntensity={1.4}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

export function CampusStreetLights() {
  return (
    <group position={[0, 0.05, 0.5]}>
      {POSTS.map(([x, y, z], i) => (
        <StreetLight key={`sl-${i}`} x={x} y={y} z={z} />
      ))}
    </group>
  );
}