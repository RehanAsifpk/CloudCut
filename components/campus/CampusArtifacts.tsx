"use client";

import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { AdditiveBlending, type Mesh, type MeshBasicMaterial } from "three";

import type { CampusArtifacts, CampusVariantSummary } from "@/src/campus/campus-artifacts";
import type { CampusBuildingId } from "@/src/campus/buildings";
import { BUILDING_SLOTS, buildingLabelPosition, type Vec3 } from "@/src/campus/city-layout";
import { AGENT_BUILDINGS, type AgentId } from "@/src/orchestration/agents-metadata";
import type { CloudCutEvent } from "@/src/types";

const LABEL_LAYER = "cloudcut-campus-label-layer";
const PROVIDER_COLOR = { aws: "#ff9900", azure: "#2f9bff" } as const;

function shortVariantLabel(v: CampusVariantSummary): string {
  const s = v.strategy.replace(/-focused|-conscious/g, "");
  return `${v.provider === "aws" ? "AWS" : "Azure"} ${s}`;
}

/* ---------- building-pinned data cards ---------- */

type Placement = "above" | "below" | "left";

/** Card sits beside the building label, so it never hides the label itself (default isometric view). */
const PLACEMENT_STYLE: Record<Placement, CSSProperties> = {
  above: { left: "50%", bottom: 20, transform: "translateX(-50%)" },
  below: { left: "50%", top: 20, transform: "translateX(-50%)" },
  left: { right: 95, top: "50%", transform: "translateY(-50%)" },
};

function BuildingCard({
  id,
  placement,
  title,
  accent,
  pulseKey,
  portal,
  children,
}: {
  id: CampusBuildingId;
  placement: Placement;
  title: string;
  accent: string;
  pulseKey?: string | number;
  portal?: RefObject<HTMLElement>;
  children: ReactNode;
}) {
  return (
    <Html
      position={buildingLabelPosition(id)}
      center
      distanceFactor={16}
      zIndexRange={[45, 0]}
      transform
      sprite
      portal={portal}
      wrapperClass={LABEL_LAYER}
      style={{ pointerEvents: "none" }}
    >
      <div className="relative h-0 w-0">
        <div
          key={pulseKey}
          className={`absolute w-max min-w-[9.5rem] max-w-[13rem] rounded-xl border bg-slate-950/92 px-2.5 py-1.5 text-white shadow-xl backdrop-blur-md ${
            pulseKey !== undefined ? "campus-card-pulse" : "campus-card-in"
          }`}
          style={{ ...PLACEMENT_STYLE[placement], borderColor: `${accent}88` }}
        >
          <p className="mb-1 text-[8px] font-semibold uppercase tracking-widest" style={{ color: accent }}>
            {title}
          </p>
          {children}
        </div>
      </div>
    </Html>
  );
}

function ArchitectureCard({
  variants,
  pulseKey,
  portal,
}: {
  variants: CampusVariantSummary[];
  pulseKey?: number;
  portal?: RefObject<HTMLElement>;
}) {
  return (
    <BuildingCard
      id="architecture_studio"
      placement="above"
      title={`${variants.length} design variants`}
      accent="#a78bfa"
      pulseKey={pulseKey}
      portal={portal}
    >
      <ul className="space-y-1">
        {variants.map((v) => (
          <li key={v.id} title={`${v.name}: ${v.services.join(", ")}`}>
            <div className="flex items-center justify-between gap-2 text-[9px] leading-tight">
              <span className="font-medium">{shortVariantLabel(v)}</span>
              <span className="text-slate-400">{v.services.length} svc</span>
            </div>
            <div className="mt-0.5 flex flex-wrap gap-[2px]">
              {v.services.map((s, i) => (
                <span
                  key={`${s}-${i}`}
                  className="h-[5px] w-[9px] rounded-[1px]"
                  style={{ background: PROVIDER_COLOR[v.provider] }}
                />
              ))}
            </div>
          </li>
        ))}
      </ul>
    </BuildingCard>
  );
}

function CostCard({
  variants,
  costs,
  winnerId,
  portal,
}: {
  variants: CampusVariantSummary[];
  costs: Record<string, number>;
  winnerId?: string;
  portal?: RefObject<HTMLElement>;
}) {
  const priced = variants.filter((v) => typeof costs[v.id] === "number");
  if (priced.length === 0) return null;
  const max = Math.max(...priced.map((v) => costs[v.id]!), 1);
  return (
    <BuildingCard id="cost_center" placement="below" title="Monthly cost (list price)" accent="#4ade80" portal={portal}>
      <ul className="space-y-1">
        {priced.map((v) => {
          const usd = costs[v.id]!;
          const winner = v.id === winnerId;
          return (
            <li key={v.id} className="text-[9px] leading-tight" title={v.name}>
              <div className="flex items-center justify-between gap-2">
                <span className={winner ? "font-semibold text-amber-300" : "font-medium"}>
                  {winner ? "★ " : ""}
                  {shortVariantLabel(v)}
                </span>
                <span className="tabular-nums font-semibold">${Math.round(usd).toLocaleString()}</span>
              </div>
              <div className="mt-0.5 h-[5px] w-full rounded-full bg-white/10">
                <div
                  className="campus-bar-grow h-full rounded-full"
                  style={{
                    width: `${Math.max(6, (usd / max) * 100)}%`,
                    background: winner ? "#facc15" : PROVIDER_COLOR[v.provider],
                  }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </BuildingCard>
  );
}

function RiskCard({
  variants,
  findings,
  portal,
}: {
  variants: CampusVariantSummary[];
  findings: CampusArtifacts["findings"];
  portal?: RefObject<HTMLElement>;
}) {
  const reviewed = variants.filter((v) => findings[v.id]);
  if (reviewed.length === 0) return null;
  return (
    <BuildingCard id="quality_risk_center" placement="left" title="Review findings" accent="#f87171" portal={portal}>
      <ul className="space-y-0.5">
        {reviewed.map((v) => {
          const f = findings[v.id]!;
          return (
            <li key={v.id} className="flex items-center justify-between gap-2 text-[9px] leading-tight" title={v.name}>
              <span className="font-medium">{shortVariantLabel(v)}</span>
              <span className="flex gap-1 tabular-nums">
                <span className={f.high > 0 ? "text-red-400" : "text-slate-500"}>{f.high} high</span>
                <span className={f.medium > 0 ? "text-amber-300" : "text-slate-500"}>{f.medium} med</span>
              </span>
            </li>
          );
        })}
      </ul>
    </BuildingCard>
  );
}

/* ---------- Solution Center: finale ---------- */

function FinaleBeacon({
  winner,
  portal,
  onOpenReport,
}: {
  winner: NonNullable<CampusArtifacts["winner"]>;
  portal?: RefObject<HTMLElement>;
  onOpenReport?: () => void;
}) {
  const beamMat = useRef<MeshBasicMaterial>(null);
  const trophy = useRef<Mesh>(null);
  const slot = BUILDING_SLOTS.solution_gallery;
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (beamMat.current) beamMat.current.opacity = 0.2 + Math.sin(t * 2) * 0.06;
    if (trophy.current) {
      trophy.current.rotation.y = t * 1.2;
      trophy.current.position.y = slot.labelHeight + 1 + Math.sin(t * 2) * 0.1;
    }
  });
  const provider = winner.provider === "aws" ? "AWS" : winner.provider === "azure" ? "Azure" : undefined;
  const cost = typeof winner.costUsd === "number" ? `$${Math.round(winner.costUsd).toLocaleString()}/mo` : undefined;
  return (
    <group>
      <group position={[slot.position[0], 0, slot.position[2]]}>
        <mesh position={[0, 6, 0]}>
          <cylinderGeometry args={[0.7, 1.6, 12, 28, 1, true]} />
          <meshBasicMaterial
            ref={beamMat}
            color="#facc15"
            transparent
            opacity={0.2}
            blending={AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.07, 0]}>
          <ringGeometry args={[2.6, 3.1, 56]} />
          <meshBasicMaterial
            color="#facc15"
            transparent
            opacity={0.55}
            blending={AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
        <mesh ref={trophy} position={[0, slot.labelHeight + 1, 0]}>
          <octahedronGeometry args={[0.4, 0]} />
          <meshStandardMaterial color="#facc15" emissive="#f59e0b" emissiveIntensity={0.8} metalness={0.4} roughness={0.3} />
        </mesh>
      </group>
      <BuildingCard id="solution_gallery" placement="above" title="★ Recommended" accent="#fcd34d" portal={portal}>
        <p className="text-[11px] font-semibold leading-tight">{winner.name ?? winner.variantId}</p>
        {provider || cost ? (
          <p className="mt-0.5 text-[9px] text-slate-300">{[provider, cost].filter(Boolean).join(" · ")}</p>
        ) : null}
        {onOpenReport ? (
          <button
            type="button"
            className="pointer-events-auto mt-1.5 w-full rounded-md bg-amber-400 px-2 py-1 text-[9px] font-semibold text-slate-950 hover:bg-amber-300"
            onClick={(e) => {
              e.stopPropagation();
              onOpenReport();
            }}
          >
            Open full report
          </button>
        ) : null}
      </BuildingCard>
    </group>
  );
}

/* ---------- Active building glow ---------- */

function BuildingGlow({ id }: { id: CampusBuildingId }) {
  const mat = useRef<MeshBasicMaterial>(null);
  const mesh = useRef<Mesh>(null);
  const slot = BUILDING_SLOTS[id];
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (mat.current) mat.current.opacity = 0.35 + Math.sin(t * 3) * 0.15;
    if (mesh.current) mesh.current.scale.setScalar(1 + (Math.sin(t * 3) + 1) * 0.04);
  });
  return (
    <mesh ref={mesh} rotation={[-Math.PI / 2, 0, 0]} position={[slot.position[0], 0.06, slot.position[2]]}>
      <ringGeometry args={[2.2, 2.5, 48]} />
      <meshBasicMaterial
        ref={mat}
        color="#38bdf8"
        transparent
        opacity={0.4}
        blending={AdditiveBlending}
        depthWrite={false}
      />
    </mesh>
  );
}

/* ---------- Handoff flights ---------- */

type Flight = { from: Vec3; to: Vec3; start: number | null };
const FLIGHT_POOL = 4;
const TRAIL = 5;
const FLIGHT_SECONDS = 1.8;

function arcPoint(f: Flight, p: number): Vec3 {
  const x = f.from[0] + (f.to[0] - f.from[0]) * p;
  const z = f.from[2] + (f.to[2] - f.from[2]) * p;
  const y = 1.2 + Math.sin(Math.PI * p) * 4.5;
  return [x, y, z];
}

const HandoffFlights = memo(function HandoffFlights({ events }: { events: CloudCutEvent[] }) {
  const seen = useRef<Set<string> | null>(null);
  const queue = useRef<Flight[]>([]);
  const orbs = useRef<Array<Mesh | null>>([]);

  useEffect(() => {
    const handoffs = events.filter((e) => e.type === "agent_handoff");
    if (seen.current === null) {
      seen.current = new Set(handoffs.map((e) => e.eventId));
      return;
    }
    for (const e of handoffs) {
      if (seen.current.has(e.eventId)) continue;
      seen.current.add(e.eventId);
      const to = e.data?.toAgentId;
      if (typeof to !== "string" || !(to in AGENT_BUILDINGS)) continue;
      const fromB = AGENT_BUILDINGS[e.agentId as AgentId] ?? e.buildingId;
      const toB = AGENT_BUILDINGS[to as AgentId];
      if (!fromB || fromB === toB) continue;
      queue.current.push({
        from: BUILDING_SLOTS[fromB as CampusBuildingId].entrance,
        to: BUILDING_SLOTS[toB].entrance,
        start: null,
      });
    }
    if (queue.current.length > FLIGHT_POOL) queue.current = queue.current.slice(-FLIGHT_POOL);
  }, [events]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    queue.current = queue.current.filter((f) => f.start === null || t - f.start < FLIGHT_SECONDS);
    for (let slot = 0; slot < FLIGHT_POOL; slot++) {
      const f = queue.current[slot];
      if (f && f.start === null) f.start = t;
      for (let k = 0; k < TRAIL; k++) {
        const orb = orbs.current[slot * TRAIL + k];
        if (!orb) continue;
        const p = f && f.start !== null ? (t - f.start) / FLIGHT_SECONDS - k * 0.035 : -1;
        if (p < 0 || p > 1) {
          orb.visible = false;
          continue;
        }
        orb.visible = true;
        const [x, y, z] = arcPoint(f!, p);
        orb.position.set(x, y, z);
      }
    }
  });

  return (
    <group>
      {Array.from({ length: FLIGHT_POOL * TRAIL }, (_, i) => {
        const k = i % TRAIL;
        return (
          <mesh
            key={i}
            visible={false}
            ref={(m) => {
              orbs.current[i] = m;
            }}
          >
            <sphereGeometry args={[0.24 * (1 - k * 0.15), 14, 14]} />
            <meshBasicMaterial
              color={k === 0 ? "#e0f2fe" : "#38bdf8"}
              transparent
              opacity={k === 0 ? 0.95 : 0.6 - k * 0.1}
              blending={AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        );
      })}
    </group>
  );
});

/* ---------- composition ---------- */

export function CampusArtifactsLayer({
  events,
  artifacts,
  activeBuildings,
  live,
  portal,
  onOpenReport,
}: {
  events: CloudCutEvent[];
  artifacts: CampusArtifacts;
  activeBuildings: Set<CampusBuildingId>;
  live: boolean;
  portal?: RefObject<HTMLElement>;
  onOpenReport?: () => void;
}) {
  const glowIds = useMemo(() => [...activeBuildings], [activeBuildings]);
  return (
    <group>
      {glowIds.map((id) => (
        <BuildingGlow key={id} id={id} />
      ))}
      {artifacts.variants.length > 0 ? (
        <ArchitectureCard
          variants={artifacts.variants}
          pulseKey={live ? artifacts.revision?.sequence : undefined}
          portal={portal}
        />
      ) : null}
      <CostCard
        variants={artifacts.variants}
        costs={artifacts.costs}
        winnerId={artifacts.winner?.variantId}
        portal={portal}
      />
      <RiskCard variants={artifacts.variants} findings={artifacts.findings} portal={portal} />
      {artifacts.winner ? (
        <FinaleBeacon winner={artifacts.winner} portal={portal} onOpenReport={onOpenReport} />
      ) : null}
      <HandoffFlights events={events} />
    </group>
  );
}
