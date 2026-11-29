import type { CampusBuildingId } from "./buildings";

export type BuildingArchitype =
  | "command_tower"
  | "research_lab"
  | "design_studio"
  | "finance_hub"
  | "watchtower"
  | "review_coliseum"
  | "gallery_pavilion";

export type BuildingVisual = {
  architype: BuildingArchitype;
  accent: string;
  trim: string;
  glass: string;
  scale: number;
  footprint: [number, number];
};

export const BUILDING_VISUALS: Record<CampusBuildingId, BuildingVisual> = {
  command_center: {
    architype: "command_tower",
    accent: "#38bdf8",
    trim: "#64748b",
    glass: "#7dd3fc",
    scale: 1.15,
    footprint: [2.2, 2.2],
  },
  requirements_lab: {
    architype: "research_lab",
    accent: "#60a5fa",
    trim: "#1e3a5f",
    glass: "#93c5fd",
    scale: 1,
    footprint: [2.4, 1.8],
  },
  architecture_studio: {
    architype: "design_studio",
    accent: "#a78bfa",
    trim: "#4c1d95",
    glass: "#c4b5fd",
    scale: 1,
    footprint: [2, 2.2],
  },
  cost_center: {
    architype: "finance_hub",
    accent: "#4ade80",
    trim: "#14532d",
    glass: "#86efac",
    scale: 1,
    footprint: [1.9, 1.9],
  },
  quality_risk_center: {
    architype: "watchtower",
    accent: "#fbbf24",
    trim: "#78350f",
    glass: "#fde68a",
    scale: 1,
    footprint: [1.8, 1.8],
  },
  review_arena: {
    architype: "review_coliseum",
    accent: "#f87171",
    trim: "#7f1d1d",
    glass: "#fca5a5",
    scale: 1.05,
    footprint: [2.6, 2.4],
  },
  solution_gallery: {
    architype: "gallery_pavilion",
    accent: "#22d3ee",
    trim: "#0e7490",
    glass: "#67e8f9",
    scale: 1.1,
    footprint: [2.8, 2.2],
  },
};