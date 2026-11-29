export const AGENT_BUILDINGS = {
  orchestrator: "command_center",
  requirements_analyst: "requirements_lab",
  solution_architect: "architecture_studio",
  aws_designer: "architecture_studio",
  azure_designer: "architecture_studio",
  variant_generator: "architecture_studio",
  cost_estimator: "cost_center",
  performance_reviewer: "quality_risk_center",
  security_reviewer: "quality_risk_center",
  optimization_critic: "review_arena",
  report_composer: "solution_gallery",
} as const;

export type AgentId = keyof typeof AGENT_BUILDINGS;

export const AGENT_NAMES: Record<AgentId, string> = {
  orchestrator: "Orchestrator",
  requirements_analyst: "Requirements Analyst",
  solution_architect: "Solution Architect",
  aws_designer: "AWS Designer",
  azure_designer: "Azure Designer",
  variant_generator: "Variant Generator",
  cost_estimator: "Cost Estimator",
  performance_reviewer: "Performance Reviewer",
  security_reviewer: "Security & Reliability Reviewer",
  optimization_critic: "Optimization Critic",
  report_composer: "Decision & Report Composer",
};