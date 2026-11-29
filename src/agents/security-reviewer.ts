import { completeJson } from "@/src/lib/llm/complete-json";
import { reviewerResponseSchema } from "@/src/schemas/agent-outputs";
import type {
  ArchitectureVariant,
  RequirementsModel,
  ReviewFinding,
} from "@/src/types";

import { SYSTEM_GUARDRAILS } from "./prompts/common";

export async function runSecurityReviewer(
  variant: ArchitectureVariant,
  requirements: RequirementsModel,
): Promise<ReviewFinding[]> {
  const { data } = await completeJson({
    schema: reviewerResponseSchema,
    label: "security_reviewer",
    system: `${SYSTEM_GUARDRAILS}\nYou are the Security & Reliability Reviewer.`,
    user: `Return JSON { findings: ReviewFinding[] } covering identity, exposure, encryption, backups, availability, SPOF.
Do not claim certification. Reference affectedComponentIds.

REQUIREMENTS_MODEL:
${JSON.stringify(requirements, null, 2)}

ARCHITECTURE_VARIANT:
${JSON.stringify(variant, null, 2)}`,
  });

  return data.findings.map((f) => ({
    ...f,
    reviewer: "security_reliability" as const,
  }));
}