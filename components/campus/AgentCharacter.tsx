"use client";

import { Outlines } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { memo, useRef } from "react";
import type { Group, Mesh, MeshBasicMaterial } from "three";

import type { CampusAgentId } from "@/src/campus/buildings";
import { useLocomotionPosesRef } from "@/src/campus/campus-locomotion-context";
import { AGENT_NAMES } from "@/src/orchestration/agents-metadata";

type Accessory =
  | "headset"
  | "clipboard"
  | "hardhat"
  | "cap"
  | "coin"
  | "visor"
  | "shield"
  | "glasses"
  | "scroll";

const UNIFORM: Record<CampusAgentId, { body: string; accent: string; hair: string; accessory: Accessory }> = {
  orchestrator: { body: "#1e293b", accent: "#38bdf8", hair: "#0f172a", accessory: "headset" },
  requirements_analyst: { body: "#1d4ed8", accent: "#93c5fd", hair: "#3f2a1d", accessory: "clipboard" },
  solution_architect: { body: "#6d28d9", accent: "#c4b5fd", hair: "#1f2937", accessory: "hardhat" },
  aws_designer: { body: "#ea580c", accent: "#fdba74", hair: "#ff9900", accessory: "cap" },
  azure_designer: { body: "#2563eb", accent: "#93c5fd", hair: "#0089d6", accessory: "cap" },
  variant_generator: { body: "#7c3aed", accent: "#ddd6fe", hair: "#4c1d95", accessory: "clipboard" },
  cost_estimator: { body: "#15803d", accent: "#86efac", hair: "#78350f", accessory: "coin" },
  performance_reviewer: { body: "#b45309", accent: "#fcd34d", hair: "#292524", accessory: "visor" },
  security_reviewer: { body: "#b91c1c", accent: "#fca5a5", hair: "#111827", accessory: "shield" },
  optimization_critic: { body: "#0f766e", accent: "#5eead4", hair: "#57534e", accessory: "glasses" },
  report_composer: { body: "#0e7490", accent: "#67e8f9", hair: "#7c2d12", accessory: "scroll" },
};

const SKIN = "#fcd9b6";
const HEAD_Y = 0.8;

function AccessoryMesh({ kind, accent }: { kind: Accessory; accent: string }) {
  switch (kind) {
    case "headset":
      return (
        <group position={[0, HEAD_Y, 0]}>
          <mesh rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.21, 0.025, 8, 24, Math.PI]} />
            <meshStandardMaterial color="#0f172a" />
          </mesh>
          <mesh position={[0.2, -0.03, 0.06]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.012, 0.012, 0.14, 6]} />
            <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={0.5} />
          </mesh>
        </group>
      );
    case "hardhat":
      return (
        <group position={[0, HEAD_Y + 0.07, 0]}>
          <mesh>
            <sphereGeometry args={[0.215, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#facc15" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0, 0.03]}>
            <cylinderGeometry args={[0.26, 0.26, 0.02, 20]} />
            <meshStandardMaterial color="#eab308" />
          </mesh>
        </group>
      );
    case "cap":
      return (
        <mesh position={[0, HEAD_Y + 0.05, 0.17]} rotation={[0.2, 0, 0]}>
          <boxGeometry args={[0.22, 0.02, 0.12]} />
          <meshStandardMaterial color={accent} />
        </mesh>
      );
    case "clipboard":
      return (
        <group position={[0.12, 0.42, 0.17]} rotation={[-0.4, 0, -0.15]}>
          <mesh>
            <boxGeometry args={[0.16, 0.2, 0.015]} />
            <meshStandardMaterial color="#92400e" />
          </mesh>
          <mesh position={[0, -0.01, 0.009]}>
            <planeGeometry args={[0.13, 0.15]} />
            <meshStandardMaterial color="#f8fafc" />
          </mesh>
        </group>
      );
    case "coin":
      return (
        <mesh position={[0, 0.5, 0.17]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.07, 0.07, 0.02, 16]} />
          <meshStandardMaterial color="#facc15" emissive="#ca8a04" emissiveIntensity={0.5} metalness={0.5} roughness={0.3} />
        </mesh>
      );
    case "visor":
      return (
        <mesh position={[0, HEAD_Y + 0.02, 0.14]}>
          <boxGeometry args={[0.3, 0.07, 0.08]} />
          <meshStandardMaterial color="#0f172a" emissive={accent} emissiveIntensity={0.6} />
        </mesh>
      );
    case "shield":
      return (
        <mesh position={[0, 0.47, 0.17]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.09, 0.06, 0.02, 6]} />
          <meshStandardMaterial color="#e2e8f0" emissive={accent} emissiveIntensity={0.25} metalness={0.4} />
        </mesh>
      );
    case "glasses":
      return (
        <group position={[0, HEAD_Y + 0.02, 0.18]}>
          {[-0.075, 0.075].map((x) => (
            <mesh key={x} position={[x, 0, 0]}>
              <torusGeometry args={[0.045, 0.01, 6, 16]} />
              <meshStandardMaterial color="#0f172a" />
            </mesh>
          ))}
        </group>
      );
    case "scroll":
      return (
        <mesh position={[0.17, 0.4, 0.12]} rotation={[0, 0, 0.3]}>
          <cylinderGeometry args={[0.035, 0.035, 0.2, 10]} />
          <meshStandardMaterial color="#fef3c7" />
        </mesh>
      );
  }
}

type Props = {
  agentId: CampusAgentId;
  selected?: boolean;
  onSelect?: () => void;
};

export const AgentCharacter = memo(function AgentCharacter({
  agentId,
  selected,
  onSelect,
}: Props) {
  const posesRef = useLocomotionPosesRef();
  const root = useRef<Group>(null);
  const body = useRef<Group>(null);
  const lLeg = useRef<Group>(null);
  const rLeg = useRef<Group>(null);
  const lArm = useRef<Group>(null);
  const rArm = useRef<Group>(null);
  const ringMat = useRef<MeshBasicMaterial>(null);
  const speech = useRef<Mesh>(null);
  const uniform = UNIFORM[agentId];
  const name = AGENT_NAMES[agentId];

  useFrame((state) => {
    const pose = posesRef.current[agentId];
    const g = root.current;
    if (!g || !pose) {
      return;
    }
    g.position.set(pose.position[0], pose.position[1], pose.position[2]);
    g.rotation.y = pose.targetYaw;
    const t = state.clock.elapsedTime;
    const walking = pose.anim === "walk";
    const working = pose.anim === "work";
    const walk = walking ? Math.sin(t * 10) : Math.sin(t * 2) * 0.15;
    const swing = walking ? 0.6 : 0.08;
    lLeg.current?.rotation.set(walk * swing, 0, 0);
    rLeg.current?.rotation.set(-walk * swing, 0, 0);
    if (working) {
      const type = Math.sin(t * 14) * 0.12;
      lArm.current?.rotation.set(-0.95 + type, 0, 0.1);
      rArm.current?.rotation.set(-0.95 - type, 0, -0.1);
    } else {
      lArm.current?.rotation.set(-walk * swing * 0.7, 0, 0.08);
      rArm.current?.rotation.set(walk * swing * 0.7, 0, -0.08);
    }
    const bob = walking ? Math.abs(Math.sin(t * 10)) * 0.04 : Math.sin(t * 1.6) * 0.008;
    g.position.y = pose.position[1] + bob;
    if (body.current) {
      body.current.rotation.x = walking ? 0.08 : working ? 0.05 : 0;
    }

    const mat = ringMat.current;
    if (mat) {
      mat.color.set(selected ? "#ffffff" : uniform.accent);
      mat.opacity = selected || pose.highlight ? 0.85 : 0.35;
    }
    const speechMesh = speech.current;
    if (speechMesh) {
      speechMesh.visible = Boolean(pose.speech && pose.highlight);
      speechMesh.position.y = 1.15 + Math.sin(t * 3) * 0.03;
    }
  });

  return (
    <group
      ref={root}
      scale={1.2}
      onClick={(e) => {
        e.stopPropagation();
        onSelect?.();
      }}
    >
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[0.28, 0.36, 24]} />
        <meshBasicMaterial ref={ringMat} color={uniform.accent} transparent opacity={0.35} />
      </mesh>
      <group ref={body}>
        <mesh position={[0, HEAD_Y, 0]} castShadow name={name}>
          <sphereGeometry args={[0.2, 18, 16]} />
          <meshStandardMaterial color={SKIN} roughness={0.6} />
          <Outlines thickness={1.2} color="#1e293b" />
        </mesh>
        <mesh position={[0, HEAD_Y + 0.05, -0.02]}>
          <sphereGeometry args={[0.205, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2.1]} />
          <meshStandardMaterial color={uniform.hair} roughness={0.8} />
        </mesh>
        {[-0.07, 0.07].map((x) => (
          <mesh key={x} position={[x, HEAD_Y + 0.02, 0.18]}>
            <sphereGeometry args={[0.025, 8, 8]} />
            <meshBasicMaterial color="#0f172a" />
          </mesh>
        ))}
        <mesh position={[0, HEAD_Y - 0.07, 0.185]}>
          <boxGeometry args={[0.06, 0.012, 0.01]} />
          <meshBasicMaterial color="#9a3412" />
        </mesh>
        <mesh position={[0, 0.46, 0]} castShadow>
          <capsuleGeometry args={[0.16, 0.2, 6, 14]} />
          <meshStandardMaterial color={uniform.body} roughness={0.55} />
        </mesh>
        <mesh position={[0, 0.42, 0.155]}>
          <boxGeometry args={[0.2, 0.05, 0.02]} />
          <meshStandardMaterial color={uniform.accent} />
        </mesh>
        <group ref={lArm} position={[-0.21, 0.6, 0]}>
          <mesh position={[0, -0.13, 0]} castShadow>
            <capsuleGeometry args={[0.05, 0.18, 4, 8]} />
            <meshStandardMaterial color={uniform.body} />
          </mesh>
          <mesh position={[0, -0.27, 0]}>
            <sphereGeometry args={[0.045, 8, 8]} />
            <meshStandardMaterial color={SKIN} />
          </mesh>
        </group>
        <group ref={rArm} position={[0.21, 0.6, 0]}>
          <mesh position={[0, -0.13, 0]} castShadow>
            <capsuleGeometry args={[0.05, 0.18, 4, 8]} />
            <meshStandardMaterial color={uniform.body} />
          </mesh>
          <mesh position={[0, -0.27, 0]}>
            <sphereGeometry args={[0.045, 8, 8]} />
            <meshStandardMaterial color={SKIN} />
          </mesh>
        </group>
        <AccessoryMesh kind={uniform.accessory} accent={uniform.accent} />
      </group>
      <group ref={lLeg} position={[-0.08, 0.3, 0]}>
        <mesh position={[0, -0.14, 0]} castShadow>
          <capsuleGeometry args={[0.06, 0.18, 4, 8]} />
          <meshStandardMaterial color="#334155" />
        </mesh>
      </group>
      <group ref={rLeg} position={[0.08, 0.3, 0]}>
        <mesh position={[0, -0.14, 0]} castShadow>
          <capsuleGeometry args={[0.06, 0.18, 4, 8]} />
          <meshStandardMaterial color="#334155" />
        </mesh>
      </group>
      <mesh ref={speech} visible={false} position={[0, 1.15, 0]}>
        <sphereGeometry args={[0.07, 10, 10]} />
        <meshStandardMaterial color="#fef08a" emissive="#facc15" emissiveIntensity={0.7} />
      </mesh>
    </group>
  );
});
