import { z } from "zod";

import { requirementsModelSchema, providerSchema } from "./domains";
import { arrayifyStrings, pickEnum } from "./llm-coerce-utils";

const TRAFFIC = ["steady", "bursty", "seasonal", "unknown"] as const;
const SENSITIVITY = ["low", "medium", "high", "unknown"] as const;
const OPS = ["low", "medium", "high", "unknown"] as const;

const REQUIREMENT_DEFAULTS = {
  frontend: false,
  apiBackend: false,
  relationalDatabase: false,
  objectStorage: false,
  authentication: false,
  paymentProcessing: false,
  backgroundJobs: false,
  notifications: false,
  caching: false,
  analytics: false,
} as const;

const OPTIONAL_CAPABILITY_FLAGS = [
  "scheduledJobs",
  "workflowOrchestration",
  "realtime",
  "streamingIngestion",
  "batchDataProcessing",
  "search",
  "aiMl",
  "fileProcessing",
] as const;

/** Normalizes common LLM shape drift before strict RequirementsModel validation. */
export function preprocessRequirementsOutput(input: unknown): unknown {
  let unwrapped: unknown = input;
  if (input && typeof input === "object" && !Array.isArray(input)) {
    const obj = input as Record<string, unknown>;
    for (const key of ["requirementsModel", "requirements_model"]) {
      const nested = obj[key];
      if (nested && typeof nested === "object" && !Array.isArray(nested)) {
        unwrapped = nested;
        break;
      }
    }
  }

  if (!unwrapped || typeof unwrapped !== "object") {
    return unwrapped;
  }

  const obj = { ...(unwrapped as Record<string, unknown>) };

  if (typeof obj.expectedUsers === "number") {
    obj.expectedUsers = { monthlyActiveUsers: obj.expectedUsers };
  } else if (!obj.expectedUsers || typeof obj.expectedUsers !== "object") {
    obj.expectedUsers = {};
  } else {
    const eu = obj.expectedUsers as Record<string, unknown>;
    obj.expectedUsers = {
      monthlyActiveUsers: toOptionalNumber(eu.monthlyActiveUsers ?? eu.mau),
      dailyActiveUsers: toOptionalNumber(eu.dailyActiveUsers),
      peakConcurrentUsers: toOptionalNumber(
        eu.peakConcurrentUsers ?? eu.peakConcurrency,
      ),
    };
  }

  const reqsIn =
    obj.requirements && typeof obj.requirements === "object"
      ? (obj.requirements as Record<string, unknown>)
      : {};
  const requirements: Record<string, boolean> = { ...REQUIREMENT_DEFAULTS };
  for (const key of Object.keys(REQUIREMENT_DEFAULTS) as Array<
    keyof typeof REQUIREMENT_DEFAULTS
  >) {
    const val = reqsIn[key];
    requirements[key] =
      typeof val === "boolean" ? val : typeof val === "string" ? val === "true" : REQUIREMENT_DEFAULTS[key];
  }
  for (const key of OPTIONAL_CAPABILITY_FLAGS) {
    const val = reqsIn[key];
    if (typeof val === "boolean") {
      requirements[key] = val;
    } else if (val === "true" || val === "false") {
      requirements[key] = val === "true";
    }
  }
  obj.requirements = requirements;

  let workload: Record<string, unknown>;
  if (typeof obj.workload === "string") {
    const w = obj.workload.toLowerCase();
    workload = {
      trafficPattern: w.includes("burst")
        ? "bursty"
        : w.includes("season")
          ? "seasonal"
          : w.includes("steady")
            ? "steady"
            : "unknown",
      dataSensitivity: "unknown",
      availabilityTarget: obj.workload,
    };
  } else if (obj.workload && typeof obj.workload === "object") {
    workload = { ...(obj.workload as Record<string, unknown>) };
  } else {
    workload = {};
  }
  obj.workload = {
    trafficPattern: pickEnum(workload.trafficPattern, TRAFFIC, "unknown"),
    dataSensitivity: pickEnum(workload.dataSensitivity, SENSITIVITY, "unknown"),
    availabilityTarget:
      typeof workload.availabilityTarget === "string"
        ? workload.availabilityTarget
        : undefined,
    latencyTargetMs: (() => {
      const ms = toOptionalNumber(workload.latencyTargetMs);
      return ms !== undefined && ms > 0 ? ms : undefined;
    })(),
  };

  const constraintsIn =
    obj.constraints && typeof obj.constraints === "object"
      ? (obj.constraints as Record<string, unknown>)
      : {};
  const providers = arrayifyStrings(constraintsIn.providers)
    .map((p) => p.toLowerCase())
    .filter((p) => providerSchema.safeParse(p).success);
  obj.constraints = {
    providers: providers.length > 0 ? providers : ["aws"],
    monthlyBudgetUsd: toOptionalNumber(
      constraintsIn.monthlyBudgetUsd ?? constraintsIn.budgetUsd,
    ),
    preferredRegions: arrayifyStrings(constraintsIn.preferredRegions),
    complianceRequirements: arrayifyStrings(constraintsIn.complianceRequirements),
    dataResidency:
      typeof constraintsIn.dataResidency === "string"
        ? constraintsIn.dataResidency
        : undefined,
    operationalComplexity: pickEnum(
      constraintsIn.operationalComplexity,
      OPS,
      "unknown",
    ),
  };

  obj.assumptions = arrayifyStrings(obj.assumptions);
  obj.unknowns = arrayifyStrings(obj.unknowns);
  obj.clarificationQuestions = arrayifyStrings(
    obj.clarificationQuestions,
    3,
  ).slice(0, 3);

  obj.businessPurpose =
    typeof obj.businessPurpose === "string" ? obj.businessPurpose : undefined;
  obj.userRoles = arrayifyStrings(obj.userRoles);
  obj.geographicDistribution =
    typeof obj.geographicDistribution === "string"
      ? obj.geographicDistribution
      : undefined;
  obj.integrations = arrayifyStrings(obj.integrations);
  obj.explicitRequirements = arrayifyStrings(obj.explicitRequirements);
  obj.inferredRequirements = arrayifyStrings(obj.inferredRequirements);
  obj.processingPatterns = arrayifyStrings(obj.processingPatterns);

  if (obj.workloadMetrics && typeof obj.workloadMetrics === "object") {
    obj.workloadMetrics = coerceWorkloadMetrics(
      obj.workloadMetrics as Record<string, unknown>,
    );
  }

  if (typeof obj.projectType !== "string" || !obj.projectType.trim()) {
    obj.projectType = "web application";
  }
  if (typeof obj.projectSummary !== "string" || !obj.projectSummary.trim()) {
    obj.projectSummary = String(obj.projectType);
  }

  return obj;
}

function coerceWorkloadMetrics(
  raw: Record<string, unknown>,
): Record<string, number | boolean> {
  const out: Record<string, number | boolean> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (key === "statedInDescription" && typeof value === "boolean") {
      out[key] = value;
      continue;
    }
    const n = toOptionalNumber(value);
    if (n !== undefined && n >= 0) {
      out[key] = n;
    }
  }
  return out;
}

function toOptionalNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim()) {
    const n = Number(value.replace(/[^0-9.]/g, ""));
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

export const requirementsFromLlmSchema = z.preprocess(
  preprocessRequirementsOutput,
  requirementsModelSchema,
);