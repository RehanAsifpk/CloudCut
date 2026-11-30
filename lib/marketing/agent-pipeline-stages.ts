/** Main forward path (orchestrator steps). */
export const AGENT_PIPELINE_MAIN_STAGES = [
  { id: "brief", label: "Brief", agent: "You", agentShort: "You", step: "brief" },
  {
    id: "requirements",
    label: "Requirements",
    agent: "Requirements Analyst",
    agentShort: "Req. analyst",
    step: "requirements",
  },
  {
    id: "logical",
    label: "Logical design",
    agent: "Solution Architect",
    agentShort: "Architect",
    step: "logical",
  },
  {
    id: "design",
    label: "Cloud variants",
    agent: "AWS / Azure Designers",
    agentShort: "Designers",
    step: "design_provider",
  },
  {
    id: "cost",
    label: "Costing",
    agent: "Cost Estimator",
    agentShort: "Cost agent",
    step: "cost",
  },
  {
    id: "reviews",
    label: "Review",
    agent: "Performance & Security",
    agentShort: "Review board",
    step: "reviews",
  },
  {
    id: "critic",
    label: "Critic",
    agent: "Optimization Critic",
    agentShort: "Critic",
    step: "critic",
  },
  {
    id: "report",
    label: "Report",
    agent: "Report Composer",
    agentShort: "Composer",
    step: "compose",
  },
] as const;

/** Shown on the feedback loop when critic requests rework. */
export const DESIGNER_REWORK_STAGE = {
  id: "redesign",
  label: "Designer rework",
  agent: "AWS / Azure Designers",
  step: "design_revision",
} as const;

export const FEEDBACK_LOOP_COPY =
  "If Review or Critic flag flaws → designer rework (`design_revision`) → back to Cloud variants → cost & review again (≤2 rounds), then optional catalogue patch.";

export const ORCHESTRATOR_LABEL = "Orchestrator routes each step";

/** @deprecated Use AGENT_PIPELINE_MAIN_STAGES — kept for any legacy imports */
export const AGENT_PIPELINE_STAGES = [
  ...AGENT_PIPELINE_MAIN_STAGES.slice(0, 7),
  DESIGNER_REWORK_STAGE,
  AGENT_PIPELINE_MAIN_STAGES[7]!,
] as const;