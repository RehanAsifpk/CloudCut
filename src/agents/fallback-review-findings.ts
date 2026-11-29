import { componentsWithCapability, variantHasCapability } from "@/src/providers/service-capabilities";
import type {
  ArchitectureVariant,
  CostEstimate,
  RequirementsModel,
  ReviewFinding,
} from "@/src/types";

export function buildFallbackReviewFindings(
  variant: ArchitectureVariant,
  requirements: RequirementsModel,
  cost?: CostEstimate,
): ReviewFinding[] {
  const componentIds = variant.components.map((c) => c.id);
  const primaryIds =
    componentIds.length > 0 ? componentIds : [variant.id];

  const findings: ReviewFinding[] = [];

  const computeIds = componentsWithCapability(variant, ["http-api", "async-worker"]).map((c) => c.id);

  if (requirements.workload.trafficPattern === "bursty") {
    const targets = computeIds.length > 0 ? computeIds : primaryIds.slice(0, 2);
    findings.push({
      reviewer: "performance",
      severity: "medium",
      title: "Bursty traffic may exceed steady-state compute",
      description:
        "Traffic pattern is bursty; promoted or spike windows may exceed default autoscale unless tuned.",
      affectedComponentIds: targets,
      evidenceOrReasoning:
        "Requirements list bursty traffic; peak concurrent users were not fully specified.",
      recommendation:
        "Load-test spike scenarios, set autoscale policies on API/worker tiers, and validate database connection pools.",
      blocksRecommendation: false,
    });
  }

  if (!requirements.expectedUsers.peakConcurrentUsers) {
    findings.push({
      reviewer: "performance",
      severity: "low",
      title: "Unknown peak concurrency",
      description: "Peak concurrent users are assumed, not measured.",
      affectedComponentIds: primaryIds,
      evidenceOrReasoning: "Peak concurrency appears in unknowns or assumptions.",
      recommendation: "Define peak concurrent users for sizing and autoscaling policies.",
      blocksRecommendation: false,
    });
  }

  if (requirements.requirements.authentication) {
    const authIds = componentsWithCapability(variant, ["user-auth"]).map((c) => c.id);
    const rateLimited = variantHasCapability(variant, ["rate-limiting", "waf"]);
    if (authIds.length === 0) {
      findings.push({
        reviewer: "security_reliability",
        severity: "high",
        title: "Authentication required but no identity service mapped",
        description: "Requirements include end-user authentication, yet no identity provider is part of the variant, implying custom credential storage.",
        affectedComponentIds: primaryIds.slice(0, 2),
        evidenceOrReasoning: "No component with user-auth capability.",
        recommendation: `Use ${variant.provider === "aws" ? "Amazon Cognito" : "Microsoft Entra External ID"} instead of storing passwords.`,
        blocksRecommendation: false,
      });
    } else if (!rateLimited) {
      findings.push({
        reviewer: "security_reliability",
        severity: "medium",
        title: "Sign-in endpoints have no rate limiting or WAF",
        description: "Public auth flows without throttling are exposed to credential stuffing and sign-up abuse.",
        affectedComponentIds: authIds,
        evidenceOrReasoning: "No component with rate-limiting or WAF capability.",
        recommendation: "Throttle auth routes at the API gateway or add a WAF rate-based rule; enable MFA for privileged users.",
        blocksRecommendation: false,
      });
    }
  }

  const budget = requirements.constraints.monthlyBudgetUsd;
  const expected = cost?.totalMonthlyExpectedUsd;
  if (budget !== undefined && expected !== undefined && expected > budget * 1.1) {
    findings.push({
      reviewer: "cost",
      severity: "high",
      title: "Indicative cost above stated budget",
      description: `Indicative estimate (${expected} USD/mo) exceeds budget (${budget} USD/mo).`,
      affectedComponentIds: primaryIds,
      evidenceOrReasoning: "Deterministic estimate from official list prices compared to the user's budget.",
      recommendation:
        "Revisit variant strategy, reduce always-on compute, or adjust scope/assumptions.",
      blocksRecommendation: true,
    });
  }

  return findings.slice(0, 6);
}