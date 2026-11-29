import { completeJson } from "@/src/lib/llm/complete-json";
import { createProviderDesignFromLlmSchema } from "@/src/schemas/coerce-architecture-variants";
import { consolidateDuplicateServices } from "@/src/providers/consolidate-variant";
import { buildFallbackVariants } from "@/src/providers/fallback-variant";
import { catalogueSummaryForPrompt } from "@/src/providers/load-catalogue";
import { validateVariantServices } from "@/src/providers/validate-variant";
import type {
  ArchitectureVariant,
  LogicalArchitecture,
  Provider,
  RequirementsModel,
  ReviewFinding,
} from "@/src/types";

import { SYSTEM_GUARDRAILS } from "./prompts/common";

const OUTPUT_EXAMPLE = `{
  "variants": [
    {
      "id": "<provider>-<strategy>-1",
      "provider": "<provider>",
      "name": "<archetype name>",
      "strategy": "cost-conscious|serverless|balanced|scalability-focused",
      "summary": "one or two sentences: the design idea and its main trade-off",
      "dataFlowNarrative": "trigger → ... → result, naming the services",
      "components": [
        {
          "id": "c1",
          "logicalComponentId": "<id from LOGICAL_ARCHITECTURE>",
          "serviceId": "<catalogue id>",
          "serviceName": "<catalogue name>",
          "purpose": "what this service does in this design",
          "configuration": { "<sizing key>": "<value>" },
          "rationale": "why this service fits the capabilityNeeds and volume better than the obvious alternative",
          "alternativeConsidered": "<catalogue service> — rejected because <deciding reason>",
          "limitations": ["relevant catalogue limit or avoidWhen risk"]
        }
      ],
      "assumptions": ["string"],
      "missingServicesOrPrices": []
    }
  ]
}`;

const CONFIG_KEYS = `Configuration keys the cost engine reads (use them; unknown keys are ignored):
- Any service with "skus": "sku" = one of its listed SKU names (instance class / plan / tier).
- Functions: "memoryMb". Containers: "vcpu", "memoryGb", "minReplicas" (0 = scale to zero).
- Databases: "multiAz" or "zoneRedundant" true for HA (doubles instance cost), "storageGb".
- Kubernetes/VM pools: "nodes". Streams: "shards"/"throughputUnits". Workflows: "steps" per run.
- Queues: "deadLetterQueue" true and "maxDeliveryAttempts" when retries matter.`;

export async function runProviderDesigner(
  provider: Provider,
  requirements: RequirementsModel,
  logical: LogicalArchitecture,
): Promise<ArchitectureVariant[]> {
  const catalogue = catalogueSummaryForPrompt(provider);
  const agentLabel = provider === "aws" ? "AWS Designer" : "Azure Designer";

  const mapVariants = (variants: ArchitectureVariant[]) =>
    variants
      .filter((v) => v.provider === provider)
      .map(validateVariantServices)
      .map(consolidateDuplicateServices);

  try {
    const { data } = await completeJson({
      schema: createProviderDesignFromLlmSchema(provider),
      label: `${provider}_designer`,
      maxTokens: 12_000,
      system: `${SYSTEM_GUARDRAILS}\nYou are the ${agentLabel} and Variant Generator.`,
      user: `Return JSON with ROOT KEY "variants" (array length 2) for provider "${provider}".
Use ONLY serviceId values from SERVICE_CATALOGUE. Every component MUST include serviceId, serviceName, logicalComponentId, purpose, rationale.
Map EVERY logical component id from LOGICAL_ARCHITECTURE to a catalogue service (a component may need two services, e.g. an API gateway + compute). "external" components are third-party systems: map them to the compute that calls them, not to a new service.

How to select services (this is the core of the job):
1. For each logical component, shortlist catalogue services whose "capabilities" cover its capabilityNeeds.
2. Reject candidates whose "avoidWhen" matches the requirements, or whose "limits" break stated volumes/durations (e.g. a 15-minute function timeout for hour-long jobs).
3. Among the rest, choose using workload scale and strategy: "idleFloorUsdPerMonth" is what the service costs while idle — at low or unknown volume prefer pay-per-use/scale-to-zero services; at sustained high utilisation provisioned capacity can be cheaper per unit.
4. Do not default to the same stack for every project. The catalogue has purpose-built services (schedulers, workflow engines, streams, ETL, search, AI, email, identity) — use them when the capabilityNeeds call for them instead of hand-building on generic compute.

The two variants MUST use different strategy values and differ in at least two service choices that matter (compute model, data store, or messaging), each justified by a real trade-off:
- cost-conscious / serverless: lowest idle cost, scale-to-zero, smallest adequate SKUs; accepts cold starts and service limits.
- balanced: managed services with moderate always-ready capacity and low ops effort.
- scalability-focused: provisioned or autoscaled capacity, HA data tier ("multiAz"/"zoneRedundant"), headroom for growth; higher floor cost.
Pick the two strategies that best fit REQUIREMENTS_MODEL (budget, volume, availability target, operational complexity). Variant names describe the design (e.g. "Scheduled serverless batch", "Containerised queue pipeline").
Every variant MUST include dataFlowNarrative naming the services end to end.
Never assign one service to several roles just to fill slots, and never map reporting/analytics/dashboards to generic compute.

If REQUIREMENTS_MODEL.workloadProfile states a recurring data volume (batch data pipeline):
- Storage: one object store with raw/processed/failed prefixes and lifecycle tiers that satisfy each dataset's retention.
- Transform engine sized for the stated volume and completion window. Make the two variants genuinely different here: managed distributed ETL (Glue, EMR Serverless, Databricks, Data Factory data flows) vs containerised workers (Batch, Container Apps jobs).
- Analytics: serverless scan over object storage (Athena, Synapse serverless) vs a warehouse (Redshift Serverless, Synapse dedicated) — pick per variant and say why.
- Orchestration/scheduling: a workflow engine with retries (Step Functions, Data Factory, Logic Apps) plus a scheduler.
- Analyst/dashboard concurrency sizes the query engine, never the processing workers.
- Do not pick a service automatically (e.g. AWS Batch); justify it against the alternative in alternativeConsidered.
Rationale must cite the deciding catalogue fact (capability, limit, idle floor, cost model) — not generic praise.

${CONFIG_KEYS}

OUTPUT SHAPE:
${OUTPUT_EXAMPLE}

SERVICE_CATALOGUE (only valid serviceId values):
${catalogue}

REQUIREMENTS_MODEL:
${JSON.stringify(requirements, null, 2)}

LOGICAL_ARCHITECTURE:
${JSON.stringify(logical, null, 2)}

Omit catalogue services that the project does not need.`,
    });

    if (data.variants.length > 0) {
      return mapVariants(data.variants);
    }
  } catch (err) {
    console.warn(
      `[${provider}_designer] LLM design failed, using deterministic fallback: ${
        err instanceof Error ? err.message.slice(0, 400) : String(err)
      }`,
    );
  }

  return mapVariants(buildFallbackVariants(provider, logical, requirements));
}

/** Rework one variant using reviewer/critic feedback — same catalogue rules as initial design. */
export async function runProviderDesignerRevision(
  prior: ArchitectureVariant,
  requirements: RequirementsModel,
  logical: LogicalArchitecture,
  input: { findings: ReviewFinding[]; revisionSummary?: string },
): Promise<ArchitectureVariant> {
  const provider = prior.provider;
  const catalogue = catalogueSummaryForPrompt(provider);
  const agentLabel = provider === "aws" ? "AWS Designer" : "Azure Designer";
  const findingsBlock = input.findings
    .map(
      (f) =>
        `- [${f.reviewer}/${f.severity}] ${f.title}: ${f.description}${
          f.recommendation ? ` → ${f.recommendation}` : ""
        }`,
    )
    .join("\n");

  const mapVariants = (variants: ArchitectureVariant[]) =>
    variants
      .filter((v) => v.provider === provider)
      .map(validateVariantServices)
      .map(consolidateDuplicateServices);

  try {
    const { data } = await completeJson({
      schema: createProviderDesignFromLlmSchema(provider),
      label: `${provider}_designer_revision`,
      maxTokens: 12_000,
      system: `${SYSTEM_GUARDRAILS}\nYou are the ${agentLabel}. You are revising an existing architecture that failed review — fix the design, do not repeat the same mistakes.`,
      user: `Return JSON with ROOT KEY "variants" (array length 1).
Revise variant id "${prior.id}" for provider "${provider}". Keep the same id and strategy unless the findings require a strategy shift (explain in summary).

Address every finding below with concrete catalogue service or configuration changes.

REVISION DIRECTIVE:
${input.revisionSummary ?? "Address reviewer and critic findings."}

FINDINGS TO ADDRESS:
${findingsBlock || "(none listed — strengthen weak components called out in the prior variant)"}

PRIOR VARIANT:
${JSON.stringify(prior, null, 2)}

${CONFIG_KEYS}

OUTPUT SHAPE:
${OUTPUT_EXAMPLE}

SERVICE_CATALOGUE:
${catalogue}

REQUIREMENTS_MODEL:
${JSON.stringify(requirements, null, 2)}

LOGICAL_ARCHITECTURE:
${JSON.stringify(logical, null, 2)}`,
    });

    const revised = data.variants[0];
    if (revised) {
      const mapped = mapVariants([{ ...revised, id: prior.id, provider: prior.provider }])[0];
      if (mapped) {
        return mapped;
      }
    }
  } catch (err) {
    console.warn(
      `[${provider}_designer_revision] LLM revision failed, keeping prior variant: ${
        err instanceof Error ? err.message.slice(0, 400) : String(err)
      }`,
    );
  }

  return prior;
}