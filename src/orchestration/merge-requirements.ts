import type { Provider, RequirementsModel, ReviewRequest } from "@/src/types";

export function mergeRequirementsWithRequest(
  model: RequirementsModel,
  request: ReviewRequest,
  allowedProviders: Provider[],
): RequirementsModel {
  const clarificationQuestions =
    request.skipClarification || request.clarificationAnswers
      ? []
      : model.clarificationQuestions;

  const preferredRegions =
    request.constraints.preferredRegions.length > 0
      ? request.constraints.preferredRegions
      : model.constraints.preferredRegions;

  const assumptions = [...model.assumptions];
  if (request.skipClarification && model.clarificationQuestions.length > 0) {
    assumptions.push(
      "User proceeded without answering clarification questions; values below are assumptions.",
    );
    for (const q of model.clarificationQuestions) {
      assumptions.push(`Unanswered: ${q}`);
    }
  }

  if (request.clarificationAnswers) {
    for (const [question, answer] of Object.entries(request.clarificationAnswers)) {
      assumptions.push(`Clarification — ${question}: ${answer}`);
    }
  }

  return {
    ...model,
    clarificationQuestions,
    assumptions,
    constraints: {
      ...model.constraints,
      providers: allowedProviders,
      monthlyBudgetUsd:
        request.constraints.monthlyBudgetUsd ?? model.constraints.monthlyBudgetUsd,
      preferredRegions,
      complianceRequirements:
        request.constraints.complianceRequirements.length > 0
          ? request.constraints.complianceRequirements
          : model.constraints.complianceRequirements,
    },
    expectedUsers: {
      ...model.expectedUsers,
      peakConcurrentUsers:
        request.constraints.peakConcurrentUsers ??
        model.expectedUsers.peakConcurrentUsers,
    },
    workload: {
      ...model.workload,
      availabilityTarget:
        request.constraints.availabilityTarget ?? model.workload.availabilityTarget,
    },
  };
}