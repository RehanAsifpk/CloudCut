import type { CampusBuildingId } from "./buildings";

export const KENNEY_BASE = "/models/campus/kenney";

export type KenneyBuildingModel = {
  file: string;
  scale: number;
  rotationY?: number;
  offsetY?: number;
};

/** CC0 — Kenney City Kit (Commercial). https://kenney.nl/assets/city-kit-commercial */
export const BUILDING_MODELS: Record<CampusBuildingId, KenneyBuildingModel> = {
  command_center: {
    file: `${KENNEY_BASE}/commercial/building-skyscraper-d.glb`,
    scale: 1.82,
    rotationY: Math.PI / 2,
    offsetY: 0,
  },
  requirements_lab: {
    file: `${KENNEY_BASE}/commercial/building-m.glb`,
    scale: 1.85,
    rotationY: 0,
  },
  architecture_studio: {
    file: `${KENNEY_BASE}/commercial/building-g.glb`,
    scale: 1.88,
    rotationY: -Math.PI / 2,
  },
  cost_center: {
    file: `${KENNEY_BASE}/commercial/building-skyscraper-b.glb`,
    scale: 1.82,
    rotationY: Math.PI,
  },
  quality_risk_center: {
    file: `${KENNEY_BASE}/commercial/building-f.glb`,
    scale: 1.86,
    rotationY: Math.PI / 4,
  },
  review_arena: {
    file: `${KENNEY_BASE}/commercial/building-l.glb`,
    scale: 1.8,
    rotationY: Math.PI / 2,
  },
  solution_gallery: {
    file: `${KENNEY_BASE}/commercial/building-skyscraper-c.glb`,
    scale: 1.78,
    rotationY: -Math.PI / 2,
  },
};

export const FILLER_MODELS: {
  file: string;
  position: [number, number, number];
  scale: number;
  rotationY?: number;
}[] = [
  {
    file: `${KENNEY_BASE}/commercial/building-a.glb`,
    position: [-13, 0, 11],
    scale: 1.5,
    rotationY: 0.3,
  },
  {
    file: `${KENNEY_BASE}/commercial/building-h.glb`,
    position: [13, 0, 11],
    scale: 1.5,
    rotationY: -0.5,
  },
  {
    file: `${KENNEY_BASE}/commercial/building-skyscraper-e.glb`,
    position: [0, 0, -12.5],
    scale: 1.4,
    rotationY: 0.2,
  },
];

export const KENNEY_PRELOAD: string[] = [
  ...Object.values(BUILDING_MODELS).map((m) => m.file),
  ...FILLER_MODELS.map((m) => m.file),
  `${KENNEY_BASE}/roads/road-crossroad-path.glb`,
  `${KENNEY_BASE}/roads/road-straight.glb`,
  `${KENNEY_BASE}/roads/road-bend.glb`,
  `${KENNEY_BASE}/cars/sedan.glb`,
  `${KENNEY_BASE}/cars/taxi.glb`,
  `${KENNEY_BASE}/cars/suv.glb`,
];