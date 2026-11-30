import { runOptimizationCritic, type CriticResult } from "@/src/agents/optimization-critic";
import { runCombinedReviewer } from "@/src/agents/combined-reviewer";
import {
  REVIEW_LENS_ORDER,
  runReviewLensBatch,
  runSpecializedReviewBoard,
  type ReviewLens,
} from "@/src/agents/specialized-reviewers";
import { parseDesignChunkMode } from "@/lib/design-chunk-mode";
import { parseReviewChunkMode } from "@/lib/review-chunk-mode";
import { attachCriticFindingsToVariants } from "@/src/orchestration/attach-critic-findings";
import {
  runProviderDesigner,
  runProviderDesignerRevision,
} from "@/src/agents/provider-designer";
import { runReportComposer } from "@/src/agents/report-composer";
import { runRequirementsAnalyst } from "@/src/agents/requirements-analyst";
import { runSolutionArchitect } from "@/src/agents/solution-architect";
import {
  assessBriefRelevance,
  IRRELEVANT_BRIEF_REJECTION_CODE,
} from "@/src/lib/guardrails/brief-relevance";
import { sanitizeProjectDescription } from "@/src/lib/guardrails/sanitize-input";
import { LlmConfigurationError } from "@/src/lib/llm";
import {
  COST_ESTIMATOR_META,
  runCostEstimatorAgent,
} from "@/src/agents/cost-estimator";
import { buildFallbackComposerResult } from "@/src/agents/fallback-composer";
import {
  buildFinalArchitectureReport,
  sanitizeReportRationale,
  type VariantBundle,
} from "@/lib/build-final-report";
import {
  parseStepBudgetMs,
  WORKFLOW_TIME_RESERVE_MS,
} from "@/lib/review-workflow-budget";
import { mergeComposerVariantScores } from "@/lib/merge-composer-scores";
import { dedupeVariantIds } from "@/src/providers/dedupe-variant-ids";
import { mergeStructurallySimilarVariants } from "@/src/providers/merge-similar-variants";
import { buildCostReviewFindings } from "@/src/agents/cost-review-findings";
import { buildReliabilityReviewFindings } from "@/src/agents/reliability-review-findings";
import { dedupeFindings } from "@/lib/dedupe-findings";
import {
  capSeverityByEvidence,
  sanitizeReviewFindings,
} from "@/lib/reviewer-finding-quality";
import {
  applyRevisionPlan,
  buildRevisionVerification,
  planRevisionsForVariant,
  verifyFindingAfterRevision,
} from "@/lib/architecture-revision";
import { findingTopicKey } from "@/lib/dedupe-findings";
import { estimateVariantCost } from "@/src/pricing/estimate-for-variant";
import { finalArchitectureReportSchema } from "@/src/schemas";
import type {
  ArchitectureVariant,
  FinalArchitectureReport,
  ReviewFinding,
  ReviewRequest,
} from "@/src/types";
import { pickRecommendedVariant } from "@/lib/pick-recommended-variant";
import { buildWorkloadInterpretation } from "@/lib/workload-interpretation";
import { reconcileRequirementsWithBrief } from "@/lib/workload-reconcile";
import { buildModelingReviewFindings } from "@/src/agents/modeling-review-findings";
import { buildEvidenceBasedRecommendationRationale } from "@/lib/recommendation-reasoning";
import { dedupeStringsPreserveOrder } from "@/lib/dedupe-strings";
import { findingBelongsToVariant } from "@/lib/finding-scope";
import {
  costsForEvent,
  findingCountsForEvent,
  variantSummariesForEvent,
} from "@/src/campus/campus-artifacts";
import { buildCoverageGapFindings, missingRequirementKeys } from "@/lib/coverage-gap-findings";
import { mergeRequirementsWithRequest } from "./merge-requirements";
import {
  initWorkflowState,
  type ReviewStepId,
  type ReviewStepResponse,
  type ReviewWorkflowState,
  withEventSequence,
} from "./review-workflow-state";
import { createWorkflowRuntime, type WorkflowRuntime } from "./review-workflow-runtime";
import { AGENT_BUILDINGS, AGENT_NAMES, type AgentId } from "./agents-metadata";

const MAX_REVISION_ROUNDS = 2;

const DISCLAIMER =
  "CloudCut provides design-time, indicative architecture guidance using official on-demand list prices applied to stated or assumed usage. " +
  "This is not a binding quote, deployment plan, or compliance certification.";

export type ExecuteStepOptions = {
  onEvent?: (event: ReviewStepResponse["events"][number]) => void;
  /** When true, skip LLM report composer (timeout / fast path). */
  useFallbackComposer?: boolean;
};

export async function executeReviewWorkflowStep(
  request: ReviewRequest,
  existingState: ReviewWorkflowState | undefined,
  options?: ExecuteStepOptions,
): Promise<ReviewStepResponse> {
  const state = existingState ?? initWorkflowState(request);
  const step = state.nextStep;
  if (!step) {
    return fail(state, "No workflow step scheduled.", [], "compose");
  }

  const startedAt = Date.now();
  const stepBudgetMs = parseStepBudgetMs();
  const assertStepTime = () => {
    if (stepBudgetMs - (Date.now() - startedAt) < WORKFLOW_TIME_RESERVE_MS) {
      throw new Error("STEP_TIME_BUDGET_EXCEEDED");
    }
  };

  const rt = createWorkflowRuntime(state.sessionId, state.eventSequence);
  if (options?.onEvent) {
    rt.bus.subscribe(options.onEvent);
  }

  try {
    const result = await runStep(step, request, state, rt, assertStepTime, options);
  const nextSeq = rt.bus.nextSequence;
  const outState = withEventSequence(result.state, nextSeq, result.state.nextStep);
    return {
      sessionId: outState.sessionId,
      step,
      status: result.status,
      state: outState,
      events: rt.stepEvents,
      report: result.report,
      clarificationQuestions: result.clarificationQuestions,
      error: result.error,
      warning: result.warning,
      rejectionCode: result.rejectionCode,
    };
  } catch (error) {
    const message =
      error instanceof LlmConfigurationError
        ? error.message
        : error instanceof Error
          ? error.message
          : "Unknown workflow error";

    const retryable = message === "STEP_TIME_BUDGET_EXCEEDED";

    rt.emit({
      type: retryable ? "session_completed" : "session_failed",
      agentId: "orchestrator",
      agentName: AGENT_NAMES.orchestrator,
      buildingId: AGENT_BUILDINGS.orchestrator,
      status: retryable ? "completed" : "failed",
      title: retryable ? "Step time limit" : "Step failed",
      message,
    });

    return {
      sessionId: state.sessionId,
      step,
      status: "failed",
      state,
      events: rt.stepEvents,
      error: retryable
        ? `${message}: retry this step (same state) or increase REVIEW_STEP_BUDGET_MS.`
        : message,
    };
  }
}

function fail(
  state: ReviewWorkflowState,
  error: string,
  events: ReviewStepResponse["events"],
  step: ReviewStepId,
): ReviewStepResponse {
  return {
    sessionId: state.sessionId,
    step,
    status: "failed",
    state,
    events,
    error,
  };
}

type StepResult = {
  status: ReviewStepResponse["status"];
  state: ReviewWorkflowState;
  report?: FinalArchitectureReport;
  clarificationQuestions?: string[];
  error?: string;
  warning?: string;
  rejectionCode?: "irrelevant_brief";
};

async function runStep(
  step: ReviewStepId,
  request: ReviewRequest,
  state: ReviewWorkflowState,
  rt: WorkflowRuntime,
  assertStepTime: () => void,
  options?: ExecuteStepOptions,
): Promise<StepResult> {
  switch (step) {
    case "requirements":
      return stepRequirements(request, state, rt, assertStepTime);
    case "logical":
      return stepLogical(state, rt, assertStepTime);
    case "design_provider":
      return stepDesignProvider(state, rt, assertStepTime);
    case "design_revision":
      return stepDesignRevision(state, rt, assertStepTime);
    case "finalize_variants":
      return stepFinalizeVariants(state, rt);
    case "cost":
      return stepCost(state, rt);
    case "reviews":
      return stepReviews(state, rt, assertStepTime);
    case "critic":
      return stepCritic(state, rt, assertStepTime);
    case "revision_round":
      return stepRevisionRound(state, rt, assertStepTime);
    case "compose":
      return stepCompose(state, rt, assertStepTime, options?.useFallbackComposer);
    default:
      return {
        status: "failed",
        state,
        error: `Unknown step: ${step satisfies never}`,
      };
  }
}

async function stepRequirements(
  request: ReviewRequest,
  state: ReviewWorkflowState,
  rt: WorkflowRuntime,
  assertStepTime: () => void,
): Promise<StepResult> {
  if (state.eventSequence === 0) {
    rt.emit({
      type: "session_started",
      agentId: "orchestrator",
      agentName: AGENT_NAMES.orchestrator,
      buildingId: AGENT_BUILDINGS.orchestrator,
      title: "Review session started",
      message: "Starting chunked architecture review workflow.",
      status: "working",
    });
  }

  const description = sanitizeProjectDescription(request.projectDescription);

  rt.emitOrchestratorVisit(
    AGENT_BUILDINGS.requirements_analyst,
    "Visiting Requirements Lab",
    "Checking that the brief is a cloud workload before deep analysis.",
  );
  assertStepTime();

  const relevance = await assessBriefRelevance(description);
  if (!relevance.ok) {
    rt.emit({
      type: "session_failed",
      agentId: "orchestrator",
      agentName: AGENT_NAMES.orchestrator,
      buildingId: AGENT_BUILDINGS.orchestrator,
      status: "failed",
      title: "Brief not supported",
      message: relevance.message,
      data: { rejectionCode: IRRELEVANT_BRIEF_REJECTION_CODE },
    });
    return {
      status: "rejected",
      state: { ...state, nextStep: null },
      error: relevance.message,
      rejectionCode: IRRELEVANT_BRIEF_REJECTION_CODE,
    };
  }

  rt.emitOrchestratorVisit(
    AGENT_BUILDINGS.requirements_analyst,
    "Visiting Requirements Lab",
    "Routing work to the requirements analyst.",
  );
  rt.emitAgentStart(
    "requirements_analyst",
    "Analyzing requirements",
    "Extracting structured requirements and unknowns.",
  );
  assertStepTime();

  let requirements = await runRequirementsAnalyst(request, description);
  requirements = mergeRequirementsWithRequest(
    requirements,
    request,
    state.allowedProviders,
  );
  const briefText = [description, ...Object.values(request.clarificationAnswers ?? {})].join("\n");
  const reconciled = reconcileRequirementsWithBrief(requirements, briefText, {
    protectedPeakConcurrentUsers: request.constraints.peakConcurrentUsers,
  });
  requirements = {
    ...reconciled.requirements,
    workloadInterpretation: buildWorkloadInterpretation(
      reconciled.requirements,
      reconciled.corrections,
    ),
  };

  rt.emitAgentDone("requirements_analyst", "Requirements ready", requirements.projectSummary);
  rt.emit({
    type: "requirements_completed",
    agentId: "requirements_analyst",
    agentName: AGENT_NAMES.requirements_analyst,
    buildingId: AGENT_BUILDINGS.requirements_analyst,
    title: "Requirements model complete",
    message: `Captured ${requirements.assumptions.length} assumptions and ${requirements.unknowns.length} unknowns.`,
    data: { unknowns: requirements.unknowns },
  });
  rt.emitAgentHandoff(
    "requirements_analyst",
    "solution_architect",
    "Forward to Solution Architect",
    `Structured requirements for “${requirements.projectType}”.`,
  );

  if (
    requirements.clarificationQuestions.length > 0 &&
    !request.skipClarification &&
    request.clarificationAnswers === undefined
  ) {
    rt.emit({
      type: "clarification_required",
      agentId: "requirements_analyst",
      agentName: AGENT_NAMES.requirements_analyst,
      buildingId: AGENT_BUILDINGS.requirements_analyst,
      status: "needs_input",
      title: "Clarification needed",
      message: "Answer up to three questions or resubmit with skipClarification.",
      data: { questions: requirements.clarificationQuestions },
    });
    rt.emit({
      type: "session_completed",
      agentId: "orchestrator",
      agentName: AGENT_NAMES.orchestrator,
      buildingId: AGENT_BUILDINGS.orchestrator,
      status: "completed",
      title: "Waiting for user input",
      message: "Workflow paused for clarification.",
    });
    return {
      status: "needs_clarification",
      state: { ...state, requirements, nextStep: null },
      clarificationQuestions: requirements.clarificationQuestions,
    };
  }

  return {
    status: "continue",
    state: { ...state, requirements, nextStep: "logical" },
  };
}

async function stepLogical(
  state: ReviewWorkflowState,
  rt: WorkflowRuntime,
  assertStepTime: () => void,
): Promise<StepResult> {
  const requirements = state.requirements;
  if (!requirements) {
    return { status: "failed", state, error: "Missing requirements state." };
  }

  rt.emitOrchestratorVisit(
    AGENT_BUILDINGS.solution_architect,
    "Visiting Architecture Studio",
    "Handing off to the solution architect.",
  );
  rt.emitAgentStart(
    "solution_architect",
    "Designing logical architecture",
    "Mapping components and data flows.",
  );
  assertStepTime();
  const logical = await runSolutionArchitect(requirements);
  rt.emitAgentDone("solution_architect", "Logical design complete", logical.summary);
  rt.emitAgentHandoff(
    "solution_architect",
    "aws_designer",
    "Package for cloud designers",
    logical.summary.slice(0, 240),
  );

  return {
    status: "continue",
    state: {
      ...state,
      logical,
      pendingProviders: [...state.allowedProviders],
      nextStep: "design_provider",
    },
  };
}

type Provider = ReviewWorkflowState["allowedProviders"][number];

async function runProviderDesignStep(
  provider: Provider,
  requirements: NonNullable<ReviewWorkflowState["requirements"]>,
  logical: NonNullable<ReviewWorkflowState["logical"]>,
  rt: WorkflowRuntime,
): Promise<{ variants: ArchitectureVariant[]; failure?: string }> {
  const designerId: AgentId = provider === "aws" ? "aws_designer" : "azure_designer";
  rt.emitAgentStart(
    designerId,
    `Designing ${provider.toUpperCase()} variants`,
    "Mapping logical components to catalogue services.",
  );
  try {
    const designed = await runProviderDesigner(provider, requirements, logical);
    rt.emitAgentDone(
      designerId,
      `${provider.toUpperCase()} variants ready`,
      `Generated ${designed.length} variant(s).`,
    );
    return { variants: designed };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Provider design failed";
    rt.emit({
      type: "agent_failed",
      agentId: designerId,
      agentName: AGENT_NAMES[designerId],
      buildingId: AGENT_BUILDINGS[designerId],
      status: "failed",
      title: `${provider.toUpperCase()} design failed`,
      message: msg,
    });
    return { variants: [], failure: `${provider}: ${msg}` };
  }
}

function continueAfterDesign(
  state: ReviewWorkflowState,
  rt: WorkflowRuntime,
  variants: ReviewWorkflowState["variants"],
  providerFailures: string[],
  pendingProviders: Provider[],
  warning?: string,
): StepResult {
  if (pendingProviders.length > 0) {
    return {
      status: "continue",
      state: {
        ...state,
        variants,
        providerFailures,
        pendingProviders,
        nextStep: "design_provider",
      },
      warning,
    };
  }

  if (variants.length === 0) {
    return {
      status: "failed",
      state: { ...state, variants, providerFailures, pendingProviders },
      error: providerFailures.join("; ") || "No architecture variants were generated.",
    };
  }

  const finalized = stepFinalizeVariants({ ...state, variants, providerFailures, pendingProviders }, rt);
  return { ...finalized, warning: warning ?? finalized.warning };
}

async function stepDesignProvider(
  state: ReviewWorkflowState,
  rt: WorkflowRuntime,
  assertStepTime: () => void,
): Promise<StepResult> {
  const requirements = state.requirements;
  const logical = state.logical;
  if (!requirements || !logical) {
    return { status: "failed", state, error: "Missing requirements or logical architecture." };
  }

  const queue = [...state.pendingProviders];
  if (queue.length === 0) {
    return { status: "failed", state, error: "No provider left in design queue." };
  }

  const designChunkMode = parseDesignChunkMode();
  const runInParallel =
    designChunkMode === "all" && queue.length === state.allowedProviders.length;

  assertStepTime();

  const providerFailures = [...state.providerFailures];
  let variants = [...state.variants];
  let remaining: Provider[] = queue;

  if (runInParallel) {
    const results = await Promise.all(
      queue.map((provider) => runProviderDesignStep(provider, requirements, logical, rt)),
    );
    for (const result of results) {
      variants.push(...result.variants);
      if (result.failure) {
        providerFailures.push(result.failure);
      }
    }
    remaining = [];
  } else {
    const provider = queue.shift()!;
    const result = await runProviderDesignStep(provider, requirements, logical, rt);
    variants.push(...result.variants);
    if (result.failure) {
      providerFailures.push(result.failure);
    }
    remaining = queue;
  }

  const warning =
    providerFailures.length > 0 && remaining.length === 0
      ? `Partial provider success: ${providerFailures.join("; ")}`
      : undefined;

  return continueAfterDesign(state, rt, variants, providerFailures, remaining, warning);
}

function stepFinalizeVariants(state: ReviewWorkflowState, rt: WorkflowRuntime): StepResult {
  let variants = dedupeVariantIds(state.variants);
  variants = mergeStructurallySimilarVariants(variants);

  rt.emit({
    type: "variants_generated",
    agentId: "variant_generator",
    agentName: AGENT_NAMES.variant_generator,
    buildingId: AGENT_BUILDINGS.variant_generator,
    title: "Architecture variants generated",
    message: `${variants.length} variant(s) ready for costing.`,
    data: { variantIds: variants.map((v) => v.id), variants: variantSummariesForEvent(variants) },
  });
  rt.emitAgentHandoff(
    "variant_generator",
    "cost_estimator",
    "Send variants to Cost Estimator",
    `${variants.length} variant(s) ready.`,
  );

  return {
    status: "continue",
    state: { ...state, variants, nextStep: "cost" },
  };
}

async function stepCost(state: ReviewWorkflowState, rt: WorkflowRuntime): Promise<StepResult> {
  const requirements = state.requirements;
  if (!requirements || state.variants.length === 0) {
    return { status: "failed", state, error: "Missing requirements or variants." };
  }

  rt.emitOrchestratorVisit(
    AGENT_BUILDINGS.cost_estimator,
    "Visiting Cost Intelligence Center",
    "Monitoring cost estimation.",
  );
  rt.emitAgentStart(
    "cost_estimator",
    "Estimating monthly cost",
    "Cost agent will call pricing catalogue tools (no invented dollars).",
  );

  const costResult = await runCostEstimatorAgent({
    variants: state.variants,
    requirements,
    onToolCall: ({ toolName, arguments: toolArgs, resultSummary }) => {
      rt.emit({
        type: "tool_call",
        agentId: COST_ESTIMATOR_META.agentId,
        agentName: COST_ESTIMATOR_META.agentName,
        buildingId: COST_ESTIMATOR_META.buildingId,
        status: "working",
        title: `Tool: ${toolName}`,
        message: resultSummary,
        data: { toolName, arguments: toolArgs, resultSummary },
      });
    },
  });

  const bundles: VariantBundle[] = state.variants.map((architecture, index) => {
    const cost =
      costResult.costs[index] ?? estimateVariantCost(architecture, requirements);
    const costFindings = buildCostReviewFindings(architecture.id, cost, requirements);
    return { architecture, cost, findings: costFindings };
  });

  rt.emitAgentDone("cost_estimator", "Cost estimates ready", costResult.summary);
  rt.emit({
    type: "cost_estimates_completed",
    agentId: "cost_estimator",
    agentName: AGENT_NAMES.cost_estimator,
    buildingId: AGENT_BUILDINGS.cost_estimator,
    title: "Cost estimates complete",
    message: `${costResult.toolSteps} agent step(s); ${bundles.length} variant(s) priced via tools.`,
    data: { toolSteps: costResult.toolSteps, costs: costsForEvent(bundles.map((b) => b.cost)) },
  });
  rt.emitAgentHandoff(
    "cost_estimator",
    "performance_reviewer",
    "Cost pack to reviewers",
    "Reviewers assess performance and security next.",
  );

  return {
    status: "continue",
    state: { ...state, bundles, nextStep: "reviews" },
  };
}

function lensAgentMeta(lens: ReviewLens): {
  agentId: AgentId;
  title: string;
  message: string;
} {
  switch (lens) {
    case "performance":
      return {
        agentId: "performance_reviewer",
        title: "Reviewing performance",
        message: "Assessing scalability and latency risks.",
      };
    case "security_reliability":
      return {
        agentId: "security_reviewer",
        title: "Reviewing security",
        message: "Assessing identity, exposure, and data handling.",
      };
    case "reliability":
      return {
        agentId: "security_reviewer",
        title: "Reviewing reliability",
        message: "Assessing resilience, recovery, and batch semantics.",
      };
    default:
      return { agentId: "performance_reviewer", title: "Reviewing", message: "" };
  }
}

function mergeLensReviews(
  accumulated: Record<string, ReviewFinding[]>,
  lensMap: Map<string, ReviewFinding[]>,
): Record<string, ReviewFinding[]> {
  const next = { ...accumulated };
  for (const [variantId, findings] of lensMap.entries()) {
    const seen = new Set((next[variantId] ?? []).map((f) => `${f.reviewer}:${f.title}`));
    const merged = [...(next[variantId] ?? [])];
    for (const f of findings) {
      const key = `${f.reviewer}:${f.title}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      merged.push(f);
    }
    next[variantId] = merged;
  }
  return next;
}

async function stepReviews(
  state: ReviewWorkflowState,
  rt: WorkflowRuntime,
  assertStepTime: () => void,
): Promise<StepResult> {
  const requirements = state.requirements;
  if (!requirements || state.bundles.length === 0) {
    return { status: "failed", state, error: "Missing bundles for review." };
  }

  const chunkMode = parseReviewChunkMode();
  const pending =
    state.pendingReviewLenses === undefined ? [...REVIEW_LENS_ORDER] : state.pendingReviewLenses;
  const accumulated = state.accumulatedLensReviews ?? {};

  if (
    chunkMode === "all" &&
    pending.length === REVIEW_LENS_ORDER.length &&
    state.accumulatedLensReviews === undefined
  ) {
    rt.emitOrchestratorVisit(
      AGENT_BUILDINGS.performance_reviewer,
      "Visiting Quality & Risk Center",
      "Running performance, security, and reliability reviews in one step.",
    );
    rt.emitAgentStart(
      "performance_reviewer",
      "Review board",
      "All review lenses in a single orchestrated step.",
    );
    assertStepTime();

    const reviewMap = await runSpecializedReviewBoard({
      variants: state.bundles.map((b) => b.architecture),
      requirements,
      costs: state.bundles.map((b) => b.cost),
    });

    const bundles = state.bundles.map((bundle) => {
      const perfSec = reviewMap.get(bundle.architecture.id) ?? [];
      const reliability = [
        ...buildReliabilityReviewFindings(bundle.architecture, requirements),
        ...buildCoverageGapFindings(bundle.architecture, requirements),
        ...buildModelingReviewFindings(bundle.architecture, bundle.cost, requirements),
      ];
      return { ...bundle, findings: [...bundle.findings, ...perfSec, ...reliability] };
    });

    rt.emitAgentDone(
      "performance_reviewer",
      "Reviews complete",
      "Performance, security, and reliability lenses finished.",
    );
    rt.emit({
      type: "reviews_completed",
      agentId: "performance_reviewer",
      agentName: AGENT_NAMES.performance_reviewer,
      buildingId: AGENT_BUILDINGS.performance_reviewer,
      title: "Reviews complete",
      message: "Performance, security, and reliability reviews finished.",
      data: {
        findings: findingCountsForEvent(
          bundles.map((b) => ({ variantId: b.architecture.id, findings: b.findings })),
        ),
      },
    });

    return {
      status: "continue",
      state: {
        ...state,
        bundles,
        pendingReviewLenses: undefined,
        accumulatedLensReviews: undefined,
        nextStep: "critic",
      },
    };
  }

  if (pending.length > 0) {
    const lens = pending[0]!;
    const meta = lensAgentMeta(lens);

    if (pending.length === REVIEW_LENS_ORDER.length) {
      rt.emitOrchestratorVisit(
        AGENT_BUILDINGS.performance_reviewer,
        "Visiting Quality & Risk Center",
        "Running specialized reviews one lens per request.",
      );
    }

    rt.emitAgentStart(meta.agentId, meta.title, meta.message);
    assertStepTime();

    const lensMap = await runReviewLensBatch({
      lens,
      variants: state.bundles.map((b) => b.architecture),
      requirements,
      costs: state.bundles.map((b) => b.cost),
    });

    const nextAccumulated = mergeLensReviews(accumulated, lensMap);
    const remaining = pending.slice(1);

    rt.emitAgentDone(meta.agentId, `${meta.title} complete`, "Lens pass finished.");

    if (remaining.length > 0) {
      return {
        status: "continue",
        state: {
          ...state,
          pendingReviewLenses: remaining,
          accumulatedLensReviews: nextAccumulated,
          nextStep: "reviews",
        },
      };
    }

    const reviewMap = new Map(Object.entries(nextAccumulated));
    const bundles = state.bundles.map((bundle) => {
      const perfSec = reviewMap.get(bundle.architecture.id) ?? [];
      const reliability = [
        ...buildReliabilityReviewFindings(bundle.architecture, requirements),
        ...buildCoverageGapFindings(bundle.architecture, requirements),
        ...buildModelingReviewFindings(bundle.architecture, bundle.cost, requirements),
      ];
      return { ...bundle, findings: [...bundle.findings, ...perfSec, ...reliability] };
    });

    rt.emit({
      type: "reviews_completed",
      agentId: "performance_reviewer",
      agentName: AGENT_NAMES.performance_reviewer,
      buildingId: AGENT_BUILDINGS.performance_reviewer,
      title: "Reviews complete",
      message: "Performance, security, and reliability reviews finished.",
      data: {
        findings: findingCountsForEvent(
          bundles.map((b) => ({ variantId: b.architecture.id, findings: b.findings })),
        ),
      },
    });

    return {
      status: "continue",
      state: {
        ...state,
        bundles,
        pendingReviewLenses: undefined,
        accumulatedLensReviews: undefined,
        nextStep: "critic",
      },
    };
  }

  return { status: "failed", state, error: "Reviews step had no pending lenses." };
}

async function stepCritic(
  state: ReviewWorkflowState,
  rt: WorkflowRuntime,
  assertStepTime: () => void,
): Promise<StepResult> {
  const requirements = state.requirements;
  if (!requirements) {
    return { status: "failed", state, error: "Missing requirements." };
  }

  rt.emitOrchestratorVisit(
    AGENT_BUILDINGS.optimization_critic,
    "Visiting Review Arena",
    "Observing optimization critic.",
  );
  rt.emitAgentStart(
    "optimization_critic",
    "Challenging architecture choices",
    "Looking for unsupported or risky decisions.",
  );
  assertStepTime();

  let critic = await runOptimizationCritic({
    requirements,
    variants: state.bundles.map((b) => b.architecture),
    costs: state.bundles.map((b) => b.cost),
    priorFindings: state.bundles.flatMap((b) => b.findings),
  });

  const gapVariantIds = state.bundles
    .filter((b) => missingRequirementKeys(b.architecture, requirements).length > 0)
    .map((b) => b.architecture.id);
  if (gapVariantIds.length > 0) {
    const revisesAll = critic.needsRevision && critic.targetVariantIds.length === 0;
    critic = {
      ...critic,
      needsRevision: true,
      targetVariantIds: revisesAll ? [] : [...new Set([...critic.targetVariantIds, ...gapVariantIds])],
    };
  }

  const targets =
    critic.targetVariantIds.length > 0
      ? critic.targetVariantIds
      : state.bundles.map((b) => b.architecture.id);

  let nextStep: ReviewStepId | null = "compose";
  let pendingVariantRedesigns = state.pendingVariantRedesigns;
  const designerReworkCompletedForCriticCycle =
    state.designerReworkCompletedForCriticCycle ?? false;

  if (critic.needsRevision && state.revisionCount < MAX_REVISION_ROUNDS) {
    if (!designerReworkCompletedForCriticCycle) {
      nextStep = "design_revision";
      pendingVariantRedesigns = targets;
    } else {
      nextStep = "revision_round";
    }
  }

  return {
    status: "continue",
    state: {
      ...state,
      critic,
      nextStep,
      pendingVariantRedesigns,
    },
  };
}

async function stepDesignRevision(
  state: ReviewWorkflowState,
  rt: WorkflowRuntime,
  assertStepTime: () => void,
): Promise<StepResult> {
  const requirements = state.requirements;
  const logical = state.logical;
  const critic = state.critic;
  const queue = [...(state.pendingVariantRedesigns ?? [])];
  if (!requirements || !logical || queue.length === 0) {
    return { status: "failed", state, error: "Missing state for design revision." };
  }

  const variantId = queue.shift()!;
  const bundle = state.bundles.find((b) => b.architecture.id === variantId);
  if (!bundle) {
    if (queue.length > 0) {
      return {
        status: "continue",
        state: { ...state, pendingVariantRedesigns: queue, nextStep: "design_revision" },
      };
    }
    return { status: "failed", state, error: `Variant ${variantId} not found for redesign.` };
  }

  const provider = bundle.architecture.provider;
  const designerId: AgentId = provider === "aws" ? "aws_designer" : "azure_designer";

  rt.emitOrchestratorVisit(
    AGENT_BUILDINGS[designerId],
    "Returning to Architecture Studio",
    `Designer rework for ${variantId} after review findings.`,
  );
  rt.emitAgentHandoff(
    "optimization_critic",
    designerId,
    "Send back to designer",
    critic?.revisionSummary ?? "Revise architecture to address reviewer findings.",
  );

  const findingsForVariant = [
    ...bundle.findings,
    ...(critic?.findings.filter((f) => findingBelongsToVariant(f, bundle.architecture)) ?? []),
  ];

  rt.emitAgentStart(
    designerId,
    `Revising ${provider.toUpperCase()} variant`,
    `Reworking ${variantId} with ${findingsForVariant.length} finding(s) in scope.`,
  );
  assertStepTime();

  const revised = await runProviderDesignerRevision(bundle.architecture, requirements, logical, {
    findings: findingsForVariant,
    revisionSummary: critic?.revisionSummary,
  });

  const variants = state.variants.map((v) => (v.id === variantId ? revised : v));
  const bundles = state.bundles.map((b) =>
    b.architecture.id === variantId
      ? { architecture: revised, cost: b.cost, findings: [] }
      : b,
  );

  rt.emitAgentDone(
    designerId,
    "Design revision complete",
    revised.summary.slice(0, 200),
  );
  rt.emit({
    type: "agent_message",
    agentId: designerId,
    agentName: AGENT_NAMES[designerId],
    buildingId: AGENT_BUILDINGS[designerId],
    title: "Revised variant",
    message: `Updated ${variantId} (${revised.components.length} components).`,
    data: { variantId, componentCount: revised.components.length },
  });

  if (queue.length > 0) {
    return {
      status: "continue",
      state: {
        ...state,
        variants,
        bundles,
        pendingVariantRedesigns: queue,
        nextStep: "design_revision",
      },
    };
  }

  const revisionCount = state.revisionCount + 1;

  return {
    status: "continue",
    state: {
      ...state,
      variants,
      bundles,
      pendingVariantRedesigns: undefined,
      designerReworkCompletedForCriticCycle: true,
      revisionCount,
      pendingReviewLenses: undefined,
      accumulatedLensReviews: undefined,
      nextStep: "cost",
    },
  };
}

async function stepRevisionRound(
  state: ReviewWorkflowState,
  rt: WorkflowRuntime,
  assertStepTime: () => void,
): Promise<StepResult> {
  const requirements = state.requirements;
  const logical = state.logical;
  const critic = state.critic;
  if (!requirements || !logical || !critic) {
    return { status: "failed", state, error: "Missing state for revision round." };
  }

  const revisionCount = state.revisionCount + 1;
  rt.emit({
    type: "revision_started",
    agentId: "optimization_critic",
    agentName: AGENT_NAMES.optimization_critic,
    buildingId: AGENT_BUILDINGS.optimization_critic,
    title: `Targeted revision round ${revisionCount}`,
    message: critic.revisionSummary ?? "Revising selected variants.",
    data: { targetVariantIds: critic.targetVariantIds },
  });

  const targets = new Set(critic.targetVariantIds);
  const roundChanges: string[] = [];
  const revisedVariantIds: string[] = [];
  let anyApplied = false;
  const architectureRevisionEntries = [...state.architectureRevisionEntries];
  const revisionLog = [...state.revisionLog];

  const criticTitles = critic.findings
    .filter((f) => f.blocksRecommendation || f.severity === "high")
    .map((f) => f.title);

  const bundles = await Promise.all(
    state.bundles.map(async (bundle) => {
      if (targets.size > 0 && !targets.has(bundle.architecture.id)) {
        return bundle;
      }

      assertStepTime();
      const ownComponentIds = new Set(bundle.architecture.components.map((c) => c.id));
      const criticForVariant = critic.findings.filter(
        (f) =>
          findingBelongsToVariant(f, bundle.architecture) &&
          (f.affectedComponentIds.length === 0 ||
            f.affectedComponentIds.some((id) => ownComponentIds.has(id))),
      );
      const plan = planRevisionsForVariant(
        bundle.architecture,
        [...bundle.findings, ...criticForVariant],
        logical,
        requirements,
      );
      if (plan.actions.length === 0) {
        return bundle;
      }

      const topicsByTitle = new Map(
        [...bundle.findings, ...criticForVariant].map((f) => [f.title, findingTopicKey(f)]),
      );
      const applied = applyRevisionPlan(bundle.architecture, plan);
      if (applied.appliedDescriptions.length === 0) {
        return bundle;
      }

      anyApplied = true;
      revisedVariantIds.push(bundle.architecture.id);
      roundChanges.push(...applied.appliedDescriptions);

      const cost = estimateVariantCost(applied.variant, requirements);
      const reviewerFindings = await runCombinedReviewer(applied.variant, requirements, cost);
      const findings = dedupeFindings(
        capSeverityByEvidence(
          sanitizeReviewFindings(
            [
              ...buildCostReviewFindings(applied.variant.id, cost, requirements),
              ...reviewerFindings,
              ...buildReliabilityReviewFindings(applied.variant, requirements),
              ...buildCoverageGapFindings(applied.variant, requirements),
              ...buildModelingReviewFindings(applied.variant, cost, requirements),
            ],
            applied.variant,
          ),
        ),
      );

      for (const action of plan.actions) {
        const title = action.addressingFindingTitle;
        const topicBefore =
          topicsByTitle.get(title) ??
          findingTopicKey({
            reviewer: "critic",
            severity: "medium",
            title,
            description: title,
            affectedComponentIds: [],
            evidenceOrReasoning: "",
            recommendation: "",
            blocksRecommendation: false,
          });
        const changesForFinding = applied.appliedByFinding[title] ?? [];
        const status = verifyFindingAfterRevision({
          findingTitle: title,
          topicBefore,
          findingsAfter: findings,
          appliedDescriptions: changesForFinding,
          skippedReasons: applied.skippedReasons,
        });
        architectureRevisionEntries.push({
          round: revisionCount,
          variantId: applied.variant.id,
          findingTitle: title,
          status,
          changesApplied: changesForFinding,
          verification: buildRevisionVerification(status, changesForFinding, findings, title),
        });
      }

      return { architecture: applied.variant, cost, findings };
    }),
  );

  const verificationNote = anyApplied
    ? `Re-costed and re-reviewed ${revisedVariantIds.length} variant(s).`
    : "No catalogue-valid structural changes were applied this round.";

  revisionLog.push({
    round: revisionCount,
    summary: critic.revisionSummary ?? `Revision ${revisionCount}`,
    changes:
      roundChanges.length > 0
        ? dedupeStringsPreserveOrder(roundChanges)
        : ["No changes applied — findings not auto-fixable or already satisfied."],
    addressingFindings:
      criticTitles.length > 0 ? criticTitles : critic.findings.map((f) => f.title).slice(0, 3),
    tradeoffs: ["Structural edits prefer additive queue/config fixes over full variant replacement."],
    variantIds: revisedVariantIds,
    verification: verificationNote,
  });

  let nextCritic: CriticResult = critic;
  if (anyApplied) {
    nextCritic = await runOptimizationCritic({
      requirements,
      variants: bundles.map((b) => b.architecture),
      costs: bundles.map((b) => b.cost),
      priorFindings: bundles.flatMap((b) => b.findings),
    });
  }

  const nextStep: ReviewStepId | null =
    anyApplied &&
    nextCritic.needsRevision &&
    revisionCount < MAX_REVISION_ROUNDS
      ? "revision_round"
      : "compose";

  return {
    status: "continue",
    state: {
      ...state,
      bundles,
      critic: nextCritic,
      revisionCount,
      revisionLog,
      architectureRevisionEntries,
      designerReworkCompletedForCriticCycle: false,
      pendingVariantRedesigns: undefined,
      nextStep,
    },
  };
}

async function stepCompose(
  state: ReviewWorkflowState,
  rt: WorkflowRuntime,
  assertStepTime: () => void,
  useFallbackComposer?: boolean,
): Promise<StepResult> {
  const requirements = state.requirements;
  const logical = state.logical;
  if (!requirements || !logical || state.bundles.length === 0) {
    return { status: "failed", state, error: "Missing state for report composition." };
  }

  let bundles = state.bundles.map((bundle) => ({
    ...bundle,
    findings: dedupeFindings(
      capSeverityByEvidence(sanitizeReviewFindings(bundle.findings, bundle.architecture)),
    ),
  }));

  const critic = state.critic;
  let globalCriticTitles = [...state.globalCriticTitles];
  if (critic) {
    const attached = attachCriticFindingsToVariants(bundles, critic.findings);
    globalCriticTitles = attached.globalCriticTitles;
    rt.emitAgentDone(
      "optimization_critic",
      "Critic review complete",
      `${critic.findings.length} critic finding(s) recorded.`,
    );
    rt.emit({
      type: "critic_feedback",
      agentId: "optimization_critic",
      agentName: AGENT_NAMES.optimization_critic,
      buildingId: AGENT_BUILDINGS.optimization_critic,
      title: "Critic feedback ready",
      message: critic.revisionSummary ?? "Critic review complete.",
    });
  }

  rt.emitOrchestratorVisit(
    AGENT_BUILDINGS.report_composer,
    "Visiting Solution Center",
    "Observing final report composition.",
  );
  rt.emitAgentStart(
    "report_composer",
    "Composing final recommendation",
    "Ranking variants and preparing roadmap.",
  );

  const findingsByVariant = Object.fromEntries(
    bundles.map((b) => [b.architecture.id, b.findings]),
  );
  const deterministicPick = pickRecommendedVariant({
    variants: bundles.map((b) => b.architecture),
    costs: bundles.map((b) => b.cost),
    findingsByVariant,
    requirements,
    logical,
  });

  assertStepTime();

  let composer;
  let finalRationale: string;
  if (useFallbackComposer) {
    composer = buildFallbackComposerResult(
      requirements,
      bundles.map((b) => b.architecture),
      bundles.map((b) => b.cost),
      findingsByVariant,
    );
    finalRationale = composer.recommendationRationale;
  } else {
    try {
      const composerRaw = await runReportComposer({
        requirements,
        variants: bundles.map((b) => b.architecture),
        costs: bundles.map((b) => b.cost),
        findingsByVariant,
        recommendedVariantId: deterministicPick.variantId,
        selectionReason: deterministicPick.reason,
      });
      composer = mergeComposerVariantScores(
        composerRaw,
        bundles.map((b) => b.architecture),
        bundles.map((b) => b.cost),
        findingsByVariant,
        requirements,
        logical,
      );
      composer.recommendedVariantId = deterministicPick.variantId;
      const evidenceRationale = buildEvidenceBasedRecommendationRationale({
        requirements,
        variants: bundles.map((b) => b.architecture),
        costs: bundles.map((b) => b.cost),
        findingsByVariant,
        logical,
        winnerId: deterministicPick.variantId,
        runnerUpId: deterministicPick.runnerUpId,
        scoreGap: deterministicPick.scoreGap,
      });
      finalRationale = sanitizeReportRationale(requirements, bundles, composer, evidenceRationale);
      composer.recommendationRationale = finalRationale;
    } catch {
      composer = buildFallbackComposerResult(
        requirements,
        bundles.map((b) => b.architecture),
        bundles.map((b) => b.cost),
        findingsByVariant,
      );
      finalRationale = composer.recommendationRationale;
    }
  }

  rt.emitAgentDone("report_composer", "Report composed", finalRationale.slice(0, 200));

  const reportCandidate = buildFinalArchitectureReport({
    sessionId: state.sessionId,
    requirements,
    logical,
    bundles,
    composer,
    recommendationRationale: finalRationale,
    revisionLog: state.revisionLog,
    architectureRevisionEntries: state.architectureRevisionEntries,
    revisionCount: state.revisionCount,
    globalCriticTitles,
    disclaimer: DISCLAIMER,
  });

  const parsed = finalArchitectureReportSchema.safeParse(reportCandidate);
  if (!parsed.success) {
    return { status: "failed", state, error: `Final report validation failed: ${parsed.error.message}` };
  }

  rt.emit({
    type: "final_report_ready",
    agentId: "report_composer",
    agentName: AGENT_NAMES.report_composer,
    buildingId: AGENT_BUILDINGS.report_composer,
    title: "Final report ready",
    message: `Recommended variant: ${parsed.data.recommendedVariantId}`,
    data: { recommendedVariantId: parsed.data.recommendedVariantId },
  });
  rt.emit({
    type: "session_completed",
    agentId: "orchestrator",
    agentName: AGENT_NAMES.orchestrator,
    buildingId: AGENT_BUILDINGS.orchestrator,
    status: "completed",
    title: "Session completed",
    message: "Architecture review finished successfully.",
  });

  const warning =
    state.providerFailures.length > 0
      ? `Partial provider success: ${state.providerFailures.join("; ")}`
      : undefined;

  return {
    status: warning ? "partial" : "completed",
    state: { ...state, bundles, globalCriticTitles, nextStep: null },
    report: parsed.data,
    warning,
  };
}