import type { CampusBuildingId } from "./buildings";

export type Vec3 = [number, number, number];

export type BuildingSlot = {
  position: Vec3;
  entrance: Vec3;
  labelHeight: number;
  yaw: number;
};

/** Spacious grid — hub center, departments on a ring with clear gaps */
export const BUILDING_SLOTS: Record<CampusBuildingId, BuildingSlot> = {
  command_center: {
    position: [0, 0, 0],
    entrance: [0, 0, 1.6],
    labelHeight: 6,
    yaw: 0,
  },
  requirements_lab: {
    position: [-6.5, 0, 5.8],
    entrance: [-5.4, 0, 4.9],
    labelHeight: 5,
    yaw: 0.12,
  },
  architecture_studio: {
    position: [6.5, 0, -2.8],
    entrance: [5.4, 0, -1.9],
    labelHeight: 4.8,
    yaw: -0.08,
  },
  cost_center: {
    position: [6.5, 0, 5.8],
    entrance: [5.4, 0, 4.9],
    labelHeight: 5.2,
    yaw: -0.1,
  },
  quality_risk_center: {
    position: [-6.5, 0, -2.8],
    entrance: [-5.4, 0, -1.9],
    labelHeight: 4.6,
    yaw: 0.15,
  },
  review_arena: {
    position: [-6.5, 0, -7.8],
    entrance: [-5.4, 0, -6.9],
    labelHeight: 4.4,
    yaw: 0.05,
  },
  solution_gallery: {
    position: [0, 0, 9.2],
    entrance: [0, 0, 8],
    labelHeight: 5,
    yaw: 0,
  },
};

export const WAYPOINTS: Record<string, Vec3> = {
  hub: [0, 0, 0.5],
  north: [0, 0, 7],
  south: [0, 0, -5.5],
  west: [-6.5, 0, 0.5],
  east: [6.5, 0, 0.5],
  sw_lab: [-6.5, 0, -5.5],
  nw_req: [-6.5, 0, 5.5],
  ne_cost: [6.5, 0, 5.5],
  se_arch: [6.5, 0, -2.5],
  north_gallery: [0, 0, 8.5],
};

const BUILDING_WP: Record<CampusBuildingId, string> = {
  command_center: "hub",
  requirements_lab: "nw_req",
  architecture_studio: "se_arch",
  cost_center: "ne_cost",
  quality_risk_center: "sw_lab",
  review_arena: "sw_lab",
  solution_gallery: "north_gallery",
};

const EDGES: [string, string][] = [
  ["hub", "north"],
  ["hub", "south"],
  ["hub", "west"],
  ["hub", "east"],
  ["north", "north_gallery"],
  ["west", "nw_req"],
  ["west", "sw_lab"],
  ["east", "ne_cost"],
  ["east", "se_arch"],
  ["south", "sw_lab"],
];

function buildAdjacency() {
  const adj = new Map<string, string[]>();
  const add = (a: string, b: string) => {
    const list = adj.get(a) ?? [];
    if (!list.includes(b)) {
      list.push(b);
    }
    adj.set(a, list);
  };
  for (const [a, b] of EDGES) {
    add(a, b);
    add(b, a);
  }
  return adj;
}

const ADJ = buildAdjacency();

function dist(a: Vec3, b: Vec3) {
  return Math.hypot(a[0] - b[0], a[2] - b[2]);
}

export function findWaypointPath(fromId: string, toId: string): string[] {
  if (fromId === toId) {
    return [fromId];
  }
  const queue = [fromId];
  const prev = new Map<string, string | null>();
  prev.set(fromId, null);
  while (queue.length > 0) {
    const node = queue.shift()!;
    if (node === toId) {
      break;
    }
    for (const next of ADJ.get(node) ?? []) {
      if (!prev.has(next)) {
        prev.set(next, node);
        queue.push(next);
      }
    }
  }
  if (!prev.has(toId)) {
    return [fromId, toId];
  }
  const path: string[] = [];
  let cur: string | null = toId;
  while (cur) {
    path.unshift(cur);
    cur = prev.get(cur) ?? null;
  }
  return path;
}

export function pathBetweenBuildings(
  from: CampusBuildingId,
  to: CampusBuildingId,
): Vec3[] {
  const fromWp = BUILDING_WP[from];
  const toWp = BUILDING_WP[to];
  const ids = findWaypointPath(fromWp, toWp);
  const points: Vec3[] = [
    BUILDING_SLOTS[from].entrance,
    ...ids.map((id) => WAYPOINTS[id]),
    BUILDING_SLOTS[to].entrance,
  ];
  const deduped: Vec3[] = [];
  for (const p of points) {
    const last = deduped[deduped.length - 1];
    if (!last || dist(last, p) > 0.12) {
      deduped.push(p);
    }
  }
  return deduped;
}

export function buildingLabelPosition(id: CampusBuildingId): Vec3 {
  const slot = BUILDING_SLOTS[id];
  return [slot.position[0], slot.labelHeight, slot.position[2]];
}

export const ROAD_POLYLINES: Vec3[][] = [];