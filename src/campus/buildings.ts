export const CAMPUS_BUILDINGS = {
  command_center: {
    label: "Central Command",
    position: [0, 0, 1] as const,
    color: "#334155",
  },
  requirements_lab: {
    label: "Requirements Lab",
    position: [-4, 0, 5] as const,
    color: "#1e3a5f",
  },
  architecture_studio: {
    label: "Cloud Architecture Campus",
    position: [4, 0, -1] as const,
    color: "#3b2f5c",
  },
  cost_center: {
    label: "Cost Intelligence Center",
    position: [4, 0, 5] as const,
    color: "#14532d",
  },
  quality_risk_center: {
    label: "Quality & Risk",
    position: [-4, 0, -1] as const,
    color: "#713f12",
  },
  review_arena: {
    label: "Review Arena",
    position: [-4, 0, -5] as const,
    color: "#7f1d1d",
  },
  solution_gallery: {
    label: "Solution Center",
    position: [0, 0, 6.5] as const,
    color: "#0e7490",
  },
} as const;

export type CampusBuildingId = keyof typeof CAMPUS_BUILDINGS;

export const AGENT_IDS = [
  "orchestrator",
  "requirements_analyst",
  "solution_architect",
  "aws_designer",
  "azure_designer",
  "variant_generator",
  "cost_estimator",
  "performance_reviewer",
  "security_reviewer",
  "optimization_critic",
  "report_composer",
] as const;

export type CampusAgentId = (typeof AGENT_IDS)[number];