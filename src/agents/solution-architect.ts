import { completeJson } from "@/src/lib/llm/complete-json";
import { logicalArchitectureFromLlmSchema } from "@/src/schemas/coerce-logical-architecture";
import type { LogicalArchitecture, RequirementsModel } from "@/src/types";

import { SYSTEM_GUARDRAILS } from "./prompts/common";

const OUTPUT_EXAMPLE = `{
  "summary": "string",
  "components": [
    {
      "id": "string-kebab-id",
      "name": "string",
      "responsibility": "what it does for THIS project",
      "category": "frontend|compute|database|storage|network|messaging|identity|observability|external",
      "capabilityNeeds": ["capability", "..."],
      "dependsOn": ["other-component-id"],
      "dataHandled": "string optional",
      "scalingNeeds": "derived from stated volumes, or 'unknown'"
    }
  ],
  "flows": [
    { "from": "component-id", "to": "component-id", "description": "what moves and why" }
  ],
  "unresolvedDesignQuestions": ["string"]
}`;

const CAPABILITY_VOCABULARY = [
  "http-api", "static-site", "ssr", "websocket", "graphql", "functions", "containers", "async-worker",
  "long-running", "batch-jobs", "scheduler", "event-triggers", "workflow", "queue", "dead-letter", "fifo",
  "pub-sub", "fan-out", "event-bus", "stream-ingestion", "stream-processing", "relational-db", "transactions",
  "key-value", "document-db", "session-store", "cache", "full-text-search", "vector-search", "object-storage",
  "archive", "file-share", "data-warehouse", "sql-on-files", "etl", "spark", "cdn", "api-gateway",
  "rate-limiting", "waf", "user-auth", "social-login", "secrets", "transactional-email", "sms", "mobile-push",
  "logging", "alerting", "tracing", "llm", "embeddings", "ocr", "document-extraction", "image-analysis",
  "nlp", "speech-to-text", "ml-hosting", "iot-ingestion",
].join(", ");

export async function runSolutionArchitect(
  requirements: RequirementsModel,
): Promise<LogicalArchitecture> {
  const { data } = await completeJson({
    schema: logicalArchitectureFromLlmSchema,
    label: "solution_architect",
    system: `${SYSTEM_GUARDRAILS}\nYou are the Solution Architect. Build a cloud-neutral logical architecture (no provider service names or SKUs).`,
    user: `Return ONE JSON object at the root (not wrapped) matching this shape:
${OUTPUT_EXAMPLE}

Rules:
- Each component MUST include id, name, responsibility, category, capabilityNeeds, dependsOn.
- capabilityNeeds: 1-4 values from this vocabulary describing what the component must do: ${CAPABILITY_VOCABULARY}.
  Designers map components to services by these capabilities, so be precise (e.g. a nightly batch job needs "batch-jobs","scheduler"; an order store needs "relational-db","transactions").
- Each flow MUST include from, to, description (non-empty strings).
- Include ONLY components justified by REQUIREMENTS_MODEL flags, explicitRequirements and integrations (no CDN, auth, payments, cache or UI unless required).
- Model the actual processing pattern: synchronous API, scheduled batch, event-driven pipeline, streaming, or workflow. Do not default every project to "API + queue + worker + database".
- Use a queue only when work must be buffered or retried independently of the producer; use a scheduler for time-based runs; use a workflow for multi-step processes with retries/branching.
- Third-party systems (CRMs, payment providers, enrichment APIs) are category "external" and are called by a compute component; add a "secrets" need to the caller.
- scalingNeeds must be derived from stated workloadMetrics (e.g. "1,500 items/month ≈ 50/day") or say the volume is unknown.

REQUIREMENTS_MODEL (validated):
${JSON.stringify(requirements, null, 2)}`,
  });

  return data;
}
