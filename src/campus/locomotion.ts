import type { CloudCutEvent } from "@/src/types";

import type { CampusAgentId, CampusBuildingId } from "./buildings";
import { AGENT_IDS } from "./buildings";
import {
  BUILDING_SLOTS,
  pathBetweenBuildings,
  type Vec3,
} from "./city-layout";
import {
  deriveAvatarStates,
  type AvatarStatus,
} from "./derive-avatar-states";
import { eventOffsetMs, sessionStartMs } from "./session-clock";

export type LocomotionPose = {
  agentId: CampusAgentId;
  position: Vec3;
  targetYaw: number;
  status: AvatarStatus;
  anim: "idle" | "walk" | "work";
  speech?: string;
  buildingId: CampusBuildingId;
  highlight: boolean;
};

const WALK_SPEED = 3.4;

const AGENT_INDEX = Object.fromEntries(
  AGENT_IDS.map((id, i) => [id, i]),
) as Record<CampusAgentId, number>;

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function lerpVec(a: Vec3, b: Vec3, t: number): Vec3 {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function pathLength(points: Vec3[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - points[i - 1][0];
    const dz = points[i][2] - points[i - 1][2];
    len += Math.hypot(dx, dz);
  }
  return len;
}

function pointAlongPath(points: Vec3[], distAlong: number): Vec3 {
  if (points.length === 0) {
    return [0, 0, 0];
  }
  if (points.length === 1 || distAlong <= 0) {
    return [...points[0]];
  }
  let remaining = distAlong;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const seg = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (remaining <= seg) {
      const t = seg > 0 ? remaining / seg : 0;
      return lerpVec(a, b, t);
    }
    remaining -= seg;
  }
  return [...points[points.length - 1]];
}

function yawToward(from: Vec3, to: Vec3): number {
  return Math.atan2(to[0] - from[0], to[2] - from[2]);
}

const OFFSETS: [number, number][] = [
  [0, 0],
  [0.55, 0.25],
  [-0.45, 0.35],
  [0.35, -0.5],
  [-0.35, -0.45],
  [0.7, -0.15],
  [-0.65, 0.1],
  [0.15, 0.75],
  [-0.2, -0.75],
  [0.85, 0.45],
  [-0.85, -0.35],
];

function homePosition(
  agentId: CampusAgentId,
  buildingId: CampusBuildingId,
): Vec3 {
  const idx = AGENT_INDEX[agentId];
  const slot = BUILDING_SLOTS[buildingId];
  const [ox, oz] = OFFSETS[idx % OFFSETS.length];
  return [slot.entrance[0] + ox, 0, slot.entrance[2] + oz];
}

type WalkTask = {
  to: CampusBuildingId;
  startMs: number;
  path: Vec3[];
  length: number;
};

function isCampusAgent(id: string): id is CampusAgentId {
  return (AGENT_IDS as readonly string[]).includes(id);
}

function isBuildingId(id: string): id is CampusBuildingId {
  return id in BUILDING_SLOTS;
}

function parseWalkTasks(events: CloudCutEvent[]): Partial<Record<CampusAgentId, WalkTask>> {
  const tasks: Partial<Record<CampusAgentId, WalkTask>> = {};
  if (events.length === 0) {
    return tasks;
  }
  const sessionStart = sessionStartMs(events);

  for (const event of events) {
    if (!event.agentId || !isCampusAgent(event.agentId)) {
      continue;
    }
    const agentId = event.agentId;
    const prior = deriveAvatarStates(
      events.filter((e) => e.sequence < event.sequence),
    );

    const scheduleWalk = (from: CampusBuildingId, to: CampusBuildingId) => {
      if (from === to) {
        return;
      }
      const path = pathBetweenBuildings(from, to);
      tasks[agentId] = {
        to,
        startMs: eventOffsetMs(event, sessionStart),
        path,
        length: Math.max(0.01, pathLength(path)),
      };
    };

    if (event.type === "agent_handoff") {
      const fromBuilding = prior[agentId].buildingId;
      const to =
        event.buildingId && isBuildingId(event.buildingId)
          ? event.buildingId
          : fromBuilding;
      scheduleWalk(fromBuilding, to);
      continue;
    }

    if (
      event.type === "agent_started" &&
      event.buildingId &&
      isBuildingId(event.buildingId)
    ) {
      scheduleWalk(prior[agentId].buildingId, event.buildingId);
    }
  }

  return tasks;
}

export function computeLocomotion(
  events: CloudCutEvent[],
  timeMs: number,
): Record<CampusAgentId, LocomotionPose> {
  const states = deriveAvatarStates(events);
  const walks = parseWalkTasks(events);
  const poses = {} as Record<CampusAgentId, LocomotionPose>;

  for (const agentId of AGENT_IDS) {
    const state = states[agentId];
    const walk = walks[agentId];
    let position = homePosition(agentId, state.buildingId);
    let anim: LocomotionPose["anim"] =
      state.status === "working" ? "work" : "idle";
    let targetYaw = BUILDING_SLOTS[state.buildingId].yaw;

    if (walk) {
      const elapsed = (timeMs - walk.startMs) / 1000;
      const distAlong = Math.min(walk.length, Math.max(0, elapsed * WALK_SPEED));
      if (elapsed > 0 && distAlong < walk.length - 0.05) {
        position = pointAlongPath(walk.path, distAlong);
        const next = pointAlongPath(walk.path, distAlong + 0.4);
        targetYaw = yawToward(position, next);
        anim = "walk";
      } else if (elapsed > 0) {
        position = homePosition(agentId, walk.to);
        targetYaw = BUILDING_SLOTS[walk.to].yaw;
        anim =
          state.status === "working" ||
          state.status === "needs-attention" ||
          state.status === "walking"
            ? "work"
            : "idle";
      }
    }

    if (
      anim !== "walk" &&
      (state.status === "working" || state.status === "needs-attention")
    ) {
      anim = "work";
    }

    poses[agentId] = {
      agentId,
      position,
      targetYaw,
      status: state.status,
      anim,
      speech: state.message,
      buildingId: state.buildingId,
      highlight: state.highlight,
    };
  }

  return poses;
}