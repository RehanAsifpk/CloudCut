import type { ArchitectureVariant, RequirementsModel } from "@/src/types";

function userStatedProviderPreference(
  requirements: RequirementsModel,
): { azure: boolean; aws: boolean; gcp: boolean } {
  const summary = `${requirements.projectSummary} ${requirements.explicitRequirements?.join(" ") ?? ""}`.toLowerCase();
  const single = requirements.constraints.providers;
  return {
    azure:
      summary.includes("prefer azure") ||
      summary.includes("azure only") ||
      summary.includes("microsoft ecosystem"),
    aws:
      summary.includes("prefer aws") ||
      summary.includes("amazon web services") ||
      (single.length === 1 && single[0] === "aws" && summary.includes("aws")),
    gcp:
      summary.includes("prefer gcp") ||
      summary.includes("google cloud"),
  };
}

const UNSUPPORTED_ECOSYSTEM =
  /\b(does not leverage|not leverage|lacks|without)\s+(azure|aws|amazon|google|gcp)('s)?\s+ecosystem\b/gi;

const INVENTED_PREFERENCE =
  /\b(which is )?preferred for (this|the) project because.{0,40}(azure|aws|google|gcp)\s+ecosystem/gi;

const GENERIC_SCALABILITY =
  /\b(offers?|provides?|has|delivers?)\s+(strong|excellent|superior)\s+scalability\b(?![^.]{0,120}\b(queue|autoscale|lambda|functions|ecs|fargate|kubernetes|partition|shard))/gi;

export function sanitizeRecommendationRationale(
  rationale: string,
  requirements: RequirementsModel,
  recommended: ArchitectureVariant | undefined,
): string {
  let text = rationale.trim();
  const prefs = userStatedProviderPreference(requirements);

  if (!prefs.azure) {
    text = text.replace(
      /\b(preferred|favors?)\s+(for\s+)?the\s+azure\s+ecosystem\b/gi,
      "fits the selected provider",
    );
    text = text.replace(
      /does not leverage azure'?s ecosystem/gi,
      "uses a different cloud provider",
    );
  }
  if (!prefs.aws) {
    text = text.replace(
      /\b(preferred|favors?)\s+(for\s+)?the\s+aws\s+ecosystem\b/gi,
      "fits the selected provider",
    );
    text = text.replace(
      /does not leverage aws'?s ecosystem/gi,
      "uses a different cloud provider",
    );
  }
  if (!prefs.gcp) {
    text = text.replace(
      /\b(preferred|favors?)\s+(for\s+)?(google cloud|gcp)\s+ecosystem\b/gi,
      "fits the selected provider",
    );
  }

  text = text.replace(INVENTED_PREFERENCE, "based on workload fit, coverage, and indicative cost");
  text = text.replace(UNSUPPORTED_ECOSYSTEM, "uses a different provider stack");
  text = text.replace(
    GENERIC_SCALABILITY,
    "supports scaling through the specific services in this variant",
  );

  text = text.replace(
    /\bbecause it scored \d+(\.\d+)? while .+ scored \d+/gi,
    "because trade-offs favor this variant for the stated workload",
  );

  if (recommended && !text.includes(recommended.id)) {
    text = `${text}\n\nSelected variant: ${recommended.name} (${recommended.id}).`.slice(
      0,
      2200,
    );
  }

  return text.trim();
}