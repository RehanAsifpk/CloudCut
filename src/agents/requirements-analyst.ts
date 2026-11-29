import { completeJson } from "@/src/lib/llm/complete-json";
import { requirementsFromLlmSchema } from "@/src/schemas/coerce-requirements";
import type { RequirementsModel, ReviewRequest } from "@/src/types";

import { SYSTEM_GUARDRAILS } from "./prompts/common";

const OUTPUT_HINT = `Return ONE JSON object (no markdown) with EXACTLY this shape:
{
  "projectType": "string",
  "projectSummary": "string",
  "expectedUsers": {
    "monthlyActiveUsers": number,
    "dailyActiveUsers": number,
    "peakConcurrentUsers": number
  },
  "requirements": {
    "frontend": boolean, "apiBackend": boolean, "relationalDatabase": boolean, "objectStorage": boolean,
    "authentication": boolean, "paymentProcessing": boolean, "backgroundJobs": boolean, "notifications": boolean,
    "caching": boolean, "analytics": boolean,
    "scheduledJobs": boolean optional, "workflowOrchestration": boolean optional, "realtime": boolean optional,
    "streamingIngestion": boolean optional, "batchDataProcessing": boolean optional, "search": boolean optional,
    "aiMl": boolean optional, "fileProcessing": boolean optional
  },
  "workload": {
    "trafficPattern": "steady"|"bursty"|"seasonal"|"unknown",
    "dataSensitivity": "low"|"medium"|"high"|"unknown",
    "availabilityTarget": "string optional",
    "latencyTargetMs": number optional
  },
  "constraints": {
    "providers": ["aws"|"azure"],
    "monthlyBudgetUsd": number optional,
    "preferredRegions": ["string"],
    "complianceRequirements": ["string"],
    "dataResidency": "string optional",
    "operationalComplexity": "low"|"medium"|"high"|"unknown"
  },
  "assumptions": ["string"],
  "unknowns": ["string"],
  "clarificationQuestions": ["string max 3"],
  "businessPurpose": "string optional",
  "userRoles": ["string"] optional,
  "geographicDistribution": "string optional",
  "integrations": ["string"] optional,
  "explicitRequirements": ["facts stated by user"] optional,
  "inferredRequirements": ["inferences from description"] optional,
  "processingPatterns": ["batch"|"event-driven"|"scheduled"|"sync API"] optional,
  "workloadMetrics": { "<standard key>": number, "statedInDescription": boolean } optional
}
expectedUsers MUST be an object, not a number. requirements MUST include every required boolean key; set each one from the description (most projects need only a few).

Flag meanings (true ONLY when the description implies it):
- frontend: a browser/mobile UI is built. apiBackend: synchronous HTTP API. relationalDatabase: transactional/relational data.
- objectStorage: files, uploads, exports, media or raw data. authentication: end users sign in. paymentProcessing: takes payments.
- backgroundJobs: async or long-running work outside the request path. notifications: email/SMS/push to users.
- caching: hot reads or sessions need a cache. analytics: reporting/BI over accumulated data.
- scheduledJobs: cron/daily/nightly runs. workflowOrchestration: multi-step processes with retries/branching/human approval.
- realtime: websockets/live updates. streamingIngestion: continuous event/telemetry streams. batchDataProcessing: ETL over large datasets.
- search: full-text or vector search. aiMl: LLM, OCR, vision, speech or ML inference. fileProcessing: uploaded documents/images are processed.

workloadMetrics standard keys (use these names when the user states the value; per-day values stay per-day, do not convert):
monthlyWorkUnits, monthlyJobRuns, monthlyHttpRequests, peakRequestsPerSecond, storedDataGb, databaseSizeGb,
dailyDataVolumeGb, monthlyDataVolumeGb, monthlyEgressGb, avgJobMinutes, avgProcessingSecondsPerUnit, avgFileSizeMb,
monthlyEmails, monthlyLlmRequests, avgInputTokens, avgOutputTokens, monthlyDocuments, monthlyImages,
connectedDevices, messagesPerDevicePerDay, monthlyAudioMinutes. Other stated counts may use descriptive camelCase keys.

Never invent MAU, request volumes or data sizes — if missing, leave the fields out and list them in unknowns.
When the user states a measurable volume, copy it into workloadMetrics and set statedInDescription true.
Label team assumptions only in "assumptions"; put user-stated facts in explicitRequirements.`;

export async function runRequirementsAnalyst(
  request: ReviewRequest,
  description: string,
): Promise<RequirementsModel> {
  const clarificationBlock = request.clarificationAnswers
    ? `CLARIFICATION_ANSWERS (treat as user facts):\n${JSON.stringify(request.clarificationAnswers, null, 2)}`
    : "CLARIFICATION_ANSWERS: none";

  const { data } = await completeJson({
    schema: requirementsFromLlmSchema,
    label: "requirements_analyst",
    system: `${SYSTEM_GUARDRAILS}\nYou are the Requirements Analyst.`,
    user: `${OUTPUT_HINT}

USER_PROJECT_DESCRIPTION:
${description}

USER_REQUESTED_CONSTRAINTS:
${JSON.stringify(request.constraints, null, 2)}

${clarificationBlock}

Infer requirement booleans only from the user's description — set flags false when not needed.
Map stated volumes into workloadMetrics using the standard keys, keeping the stated unit and time basis (200 GB per day → dailyDataVolumeGb: 200; never divide a daily value by 30).
Use monthlyWorkUnits only for a stated COUNT of items per month (e.g. "20,000 leads per month"); never derive counts from data sizes (GB/TB) and never invent records, files, queries or jobs.
expectedUsers.monthlyActiveUsers / dailyActiveUsers only when the brief states active users; named roles (analysts, dashboard users, engineers) are not MAU — list them in userRoles instead.
peakConcurrentUsers only from a stated concurrency (use the upper bound of a stated range).
Do not ask clarification questions about values the brief already states.
Use monthlyJobRuns only when the user states a run frequency (e.g. "nightly" = 30, "hourly" = 730); "per month" describing a volume is not a job frequency.
If peak concurrency, region, or recovery needs are missing, add focused clarificationQuestions (max 3) and list unknowns.`,
  });

  return data;
}