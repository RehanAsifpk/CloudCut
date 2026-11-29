/** AgentCity-inspired palette (navy void + cool island + muted facades). */
export const PALETTE = {
  void: "#0a1628",
  voidDeep: "#060d18",
  island: "#c5dce6",
  islandEdge: "#9eb4c4",
  grass: "#7ec8a0",
  grassDark: "#5fad7d",
  asphalt: "#2d333b",
  asphaltLight: "#3d4450",
  sidewalk: "#b8c5d0",
  roadDash: "#f8fafc",
  facade: "#5c6672",
  facadeDark: "#434b56",
  facadeLight: "#7a8694",
  window: "#67e8f9",
  windowDim: "#3b82a6",
  roofGreen: "#4ade80",
  accentYellow: "#facc15",
  accentBlue: "#38bdf8",
  carYellow: "#fbbf24",
  carRed: "#ef4444",
  carWhite: "#f1f5f9",
} as const;

export const BUILDING_ICONS: Record<string, string> = {
  command_center: "🎯",
  requirements_lab: "🔬",
  architecture_studio: "☁️",
  cost_center: "📊",
  quality_risk_center: "🛡️",
  review_arena: "⚔️",
  solution_gallery: "✨",
} as const;