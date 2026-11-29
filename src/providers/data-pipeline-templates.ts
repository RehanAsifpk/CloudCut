import { profileValue } from "@/lib/workload-quantities";
import type { ArchitectureVariant, LogicalArchitecture, Provider, RequirementsModel } from "@/src/types";

import { getCatalogueForProvider } from "./load-catalogue";

type Role = "store" | "ingest" | "transform" | "orchestrate" | "schedule" | "analytics" | "monitor" | "secrets";

type Slot = {
  role: Role;
  serviceId: string;
  purpose: string;
  rationale: string;
  alternative: string;
  configuration?: Record<string, string | number | boolean>;
  limitations?: string[];
};

type Archetype = {
  key: string;
  name: string;
  strategy: ArchitectureVariant["strategy"];
  summary: string;
  narrative: string;
  slots: Slot[];
};

/** True when the brief states a recurring data volume processed in batches. */
export function isBatchDataWorkload(requirements: RequirementsModel): boolean {
  const profile = requirements.workloadProfile;
  return (
    profileValue(profile, "dataIngestDaily") !== undefined &&
    (profileValue(profile, "runsPerDay") !== undefined || requirements.requirements.batchDataProcessing === true)
  );
}

function archetypes(provider: Provider, requirements: RequirementsModel): Archetype[] {
  const profile = requirements.workloadProfile;
  const external = profileValue(profile, "externalApiSources") !== undefined;
  const window = profileValue(profile, "processingWindowHours");
  const windowText = window ? `the ${window}-hour completion window` : "the processing window";
  const lifecycle = "S3 lifecycle: Standard → Standard-IA after 30 days → Glacier Instant Retrieval after 90 days; expire per dataset retention";
  const azLifecycle = "Lifecycle management: Hot → Cool after 30 days → Cold after 90 days; delete per dataset retention";
  const secrets = (id: string, name: string): Slot[] =>
    external
      ? [{ role: "secrets", serviceId: id, purpose: "Partner API credentials and connection strings", rationale: `${name} keeps partner API keys out of code and rotates them; pipelines read them at run start.`, alternative: "Environment variables — rejected because keys would be visible in job definitions and cannot be rotated centrally." }]
      : [];

  if (provider === "aws") {
    return [
      {
        key: "managed-etl",
        name: "Managed distributed ETL (Glue + Athena)",
        strategy: "serverless",
        summary: "Serverless Spark ETL on AWS Glue over an S3 data lake, queried in place with Athena. No clusters or workers to run; cost scales with data processed and scanned.",
        narrative: `EventBridge Scheduler → Step Functions → ${external ? "Lambda collectors pull partner APIs into" : "file drops land in"} S3 raw/ → Glue Spark job cleans, validates and writes Parquet to S3 processed/ (failed records to S3 failed/) → Athena queries for analysts and dashboards.`,
        slots: [
          { role: "store", serviceId: "aws-s3", purpose: "Data lake: raw/, processed/ and failed/ prefixes with per-prefix lifecycle and retention", rationale: "One bucket with prefix-level lifecycle rules satisfies the different raw and processed retention periods without duplicating storage components.", alternative: "Separate buckets per dataset — rejected because it adds components and policies without lowering cost; prefixes get independent lifecycle rules.", configuration: { lifecycle } },
          ...(external ? [{ role: "ingest" as const, serviceId: "aws-lambda", purpose: "Collect data from partner APIs into S3 raw/", rationale: "API collection is I/O-bound and parallel per source; Lambda scales per source with no idle cost.", alternative: "Glue Python shell jobs — rejected because each collector would pay a 1-minute minimum per DPU and API pagination fits short functions better.", limitations: ["15-minute limit per invocation — paginate large sources"] }] : []),
          { role: "transform", serviceId: "aws-glue", purpose: "Clean, validate and transform the daily batch with Spark; write Parquet partitions and route failed records", rationale: `Distributed Spark parallelises the daily volume across DPUs to meet ${windowText}; Glue Data Catalog provides the tables Athena queries.`, alternative: "Amazon EMR Serverless — rejected because it needs separate catalogue setup and job packaging; it is cheaper per vCPU-hour, so it is the next step if Glue DPU cost dominates.", configuration: { workerType: "G.1X" } },
          { role: "orchestrate", serviceId: "aws-step-functions", purpose: "Run collection → transform → data-quality checks with retries and failure alerts", rationale: "Standard workflows give per-step retries, timeouts and a visible run history for the 3-person data team.", alternative: "Glue workflows — rejected because they cannot orchestrate the Lambda collectors and alerting in one place." },
          { role: "schedule", serviceId: "aws-eventbridge-scheduler", purpose: "Trigger the daily pipeline", rationale: "Cron schedule with time zone support and no idle cost.", alternative: "Cron on an instance — rejected because it adds a server to patch for a single daily trigger." },
          { role: "analytics", serviceId: "aws-athena", purpose: "Serverless SQL for analysts and dashboards over processed Parquet", rationale: "No idle cost; pay per TB scanned, which partitioning and Parquet keep small.", alternative: "Amazon Redshift Serverless — rejected for this variant because it bills RPU-hours whenever queries run; it is the better choice if scan volume grows (see the warehouse variant)." },
          { role: "monitor", serviceId: "aws-cloudwatch", purpose: "Pipeline logs, run metrics and SLA alarms (job duration vs window)", rationale: "Native sink for Glue, Lambda and Step Functions logs and alarms.", alternative: "Third-party APM — rejected because it is billed outside the cloud budget." },
          ...secrets("aws-secrets-manager", "Secrets Manager"),
        ],
      },
      {
        key: "container-warehouse",
        name: "Containerised workers + warehouse (Batch + Redshift Serverless)",
        strategy: "balanced",
        summary: "Containerised Python workers on AWS Batch (Fargate) process partitioned files in parallel; curated data loads into Redshift Serverless for concurrent BI queries.",
        narrative: `EventBridge Scheduler → Step Functions → AWS Batch array job (${external ? "collect partner APIs, " : ""}clean, validate, transform per file partition) reading S3 raw/ and writing S3 processed/ + failed/ → Redshift COPY of the last 90 days → analysts and dashboards query Redshift.`,
        slots: [
          { role: "store", serviceId: "aws-s3", purpose: "Data lake: raw/, processed/ and failed/ prefixes with per-prefix lifecycle and retention", rationale: "Durable landing and long-term retention; only the recent query window is loaded into the warehouse.", alternative: "Keeping all history in Redshift managed storage — rejected because it costs ~6× S3 Glacier Instant Retrieval for data rarely queried.", configuration: { lifecycle } },
          { role: "transform", serviceId: "aws-batch", purpose: `${external ? "Collect from partner APIs and " : ""}clean/validate/transform file partitions as a parallel array job`, rationale: "Plain containers reuse existing Python code and control per-record retries; array jobs fan out across file partitions.", alternative: "AWS Glue — rejected for this variant to avoid Spark; the trade-off is that partitioning, retries and joins must be engineered by the team.", configuration: { vcpu: 4, memoryGb: 8 }, limitations: ["No distributed shuffle — large joins/aggregations must be pushed to the warehouse"] },
          { role: "orchestrate", serviceId: "aws-step-functions", purpose: "Submit the Batch array job, wait, run the Redshift load and data-quality checks", rationale: "Native Batch and Redshift Data API integrations with retries.", alternative: "Batch job dependencies only — rejected because they cannot run the warehouse load and alerting steps." },
          { role: "schedule", serviceId: "aws-eventbridge-scheduler", purpose: "Trigger the daily pipeline", rationale: "Cron schedule with no idle cost.", alternative: "Cron on an instance — rejected because it adds a server to patch." },
          { role: "analytics", serviceId: "aws-redshift-serverless", purpose: "Warehouse for concurrent analyst and dashboard queries over the recent 90 days", rationale: "Predictable performance for peak concurrent analysts; no per-TB scan charges.", alternative: "Amazon Athena — rejected for this variant because heavy repeated dashboard scans would bill per TB; Athena remains cheaper at low query volume." },
          { role: "monitor", serviceId: "aws-cloudwatch", purpose: "Job logs, run metrics and SLA alarms", rationale: "Native sink for Batch and Step Functions.", alternative: "Third-party APM — rejected because it is billed outside the cloud budget." },
          ...secrets("aws-secrets-manager", "Secrets Manager"),
        ],
      },
    ];
  }

  return [
    {
      key: "managed-etl",
      name: "Managed distributed ETL (Data Factory + Databricks)",
      strategy: "serverless",
      summary: "Data Factory orchestrates and copies; Databricks serverless jobs run the Spark transforms; analysts query lake files with Synapse serverless SQL.",
      narrative: `Data Factory schedule trigger → ${external ? "copy activities pull partner APIs and file drops into" : "file drops land in"} Blob raw/ → Databricks serverless job cleans, validates and writes Parquet/Delta to processed/ (failed records to failed/) → Synapse serverless SQL for analysts and dashboards.`,
      slots: [
        { role: "store", serviceId: "azure-blob-storage", purpose: "Data lake (ADLS Gen2): raw/, processed/ and failed/ containers with lifecycle per container", rationale: "One storage account with per-container lifecycle rules satisfies both retention periods without duplicate storage components.", alternative: "Separate storage accounts per dataset — rejected because they add components without lowering cost.", configuration: { lifecycle: azLifecycle } },
        { role: "orchestrate", serviceId: "azure-data-factory", purpose: "Schedule trigger, copy activities for ingestion, and pipeline orchestration with retries", rationale: "Built-in connectors for HTTP/REST and file sources plus schedule triggers in one service.", alternative: "Logic Apps — rejected because bulk copy of large files is cheaper and faster with Data Factory DIUs." },
        { role: "transform", serviceId: "azure-databricks", purpose: "Spark transforms: clean, validate, deduplicate and write partitioned output", rationale: `Serverless jobs compute parallelises the daily volume to meet ${windowText} without managing clusters.`, alternative: "Data Factory mapping data flows — rejected because they bill at least 8 vCores plus start-up per run and are harder to test; acceptable for simple transforms." },
        { role: "analytics", serviceId: "azure-synapse-serverless", purpose: "Serverless SQL for analysts and dashboards over processed Parquet", rationale: "No idle cost; billed per TB processed, kept small by partitioning.", alternative: "Synapse dedicated SQL pool — rejected for this variant because it bills per hour while resumed; better for heavy concurrent dashboards (see warehouse variant)." },
        { role: "monitor", serviceId: "azure-monitor", purpose: "Pipeline logs, run metrics and SLA alerts", rationale: "Native diagnostics sink for Data Factory and Databricks.", alternative: "Third-party APM — rejected because it is billed outside the cloud budget." },
        ...secrets("azure-key-vault", "Key Vault"),
      ],
    },
    {
      key: "container-warehouse",
      name: "Containerised workers + warehouse (Container Apps jobs + Synapse dedicated)",
      strategy: "balanced",
      summary: "Container Apps jobs run parallel Python workers over file partitions; curated data loads into a pausable Synapse dedicated SQL pool for concurrent BI.",
      narrative: `Logic Apps schedule → Container Apps jobs (${external ? "collect partner APIs, " : ""}clean, validate, transform per partition) reading Blob raw/ and writing processed/ + failed/ → load the last 90 days into Synapse dedicated SQL pool → analysts and dashboards; pool paused outside business hours.`,
      slots: [
        { role: "store", serviceId: "azure-blob-storage", purpose: "Data lake: raw/, processed/ and failed/ containers with lifecycle per container", rationale: "Durable landing and long-term retention; only the recent query window is loaded into the warehouse.", alternative: "All history in the dedicated pool — rejected because provisioned storage costs ~6× the Cold tier.", configuration: { lifecycle: azLifecycle } },
        { role: "transform", serviceId: "azure-container-apps", purpose: `${external ? "Collect from partner APIs and " : ""}clean/validate/transform file partitions as parallel jobs`, rationale: "Scale-to-zero jobs reuse existing Python code; parallelism set per execution.", alternative: "Azure Batch — rejected because pool and VM image management adds operational work for a 3-person team; cheaper per vCPU at sustained scale.", configuration: { vcpu: 2, memoryGb: 4, minReplicas: 0 }, limitations: ["No distributed shuffle — large joins must be pushed to the warehouse"] },
        { role: "orchestrate", serviceId: "azure-logic-apps", purpose: "Daily schedule, start jobs, run the warehouse load, pause/resume the pool, alert on failure", rationale: "Low-code workflow with schedule trigger and retries.", alternative: "Data Factory — rejected for this variant because it would only orchestrate (no copy or data flow), duplicating the scheduler role." },
        { role: "analytics", serviceId: "azure-synapse-dedicated", purpose: "Provisioned warehouse for concurrent analyst and dashboard queries over the recent 90 days", rationale: "Concurrency slots sized to the stated peak; no per-TB scan charges; pausable.", alternative: "Synapse serverless SQL — rejected for this variant because repeated dashboard scans bill per TB processed." },
        { role: "monitor", serviceId: "azure-monitor", purpose: "Job logs, metrics and SLA alerts", rationale: "Native sink for Container Apps and Logic Apps.", alternative: "Third-party APM — rejected because it is billed outside the cloud budget." },
        ...secrets("azure-key-vault", "Key Vault"),
      ],
    },
  ];
}

const ROLE_PATTERNS: Record<Role, RegExp> = {
  store: /lake|storage|raw|bucket|archive|landing|retain|blob/i,
  ingest: /ingest|collect|source|partner|api|drop|extract|fetch/i,
  transform: /transform|clean|process|etl|validat|enrich|spark|compute/i,
  orchestrate: /orchestr|workflow|pipeline|coordinat/i,
  schedule: /schedul|cron|trigger|daily/i,
  analytics: /analytic|report|bi\b|dashboard|query|warehouse|sql/i,
  monitor: /monitor|observ|log|alert|metric/i,
  secrets: /secret|credential|key|identity/i,
};

const ROLE_CATEGORIES: Partial<Record<Role, string[]>> = {
  store: ["storage"],
  transform: ["compute"],
  analytics: ["database", "frontend"],
  monitor: ["observability"],
  secrets: ["identity"],
  ingest: ["external"],
  orchestrate: ["messaging"],
};

function logicalIdFor(role: Role, logical: LogicalArchitecture): string {
  const byText = logical.components.find((c) => ROLE_PATTERNS[role].test(`${c.name} ${c.responsibility}`));
  const byCategory = logical.components.find((c) => ROLE_CATEGORIES[role]?.includes(c.category));
  return (byText ?? byCategory ?? logical.components[0])?.id ?? role;
}

/** Two genuinely different data-pipeline designs: managed distributed ETL vs containerised workers + warehouse. */
export function buildDataPipelineVariants(
  provider: Provider,
  logical: LogicalArchitecture,
  requirements: RequirementsModel,
): ArchitectureVariant[] {
  const catalogue = getCatalogueForProvider(provider);
  return archetypes(provider, requirements).map((a, index) => {
    const id = `${provider}-${a.key}-${index + 1}`;
    return {
      id,
      provider,
      name: a.name,
      strategy: a.strategy,
      summary: a.summary,
      dataFlowNarrative: a.narrative,
      components: a.slots.map((s, i) => ({
        id: `${id}-c${i + 1}`,
        logicalComponentId: logicalIdFor(s.role, logical),
        serviceId: s.serviceId,
        serviceName: catalogue.find((c) => c.id === s.serviceId)?.displayName ?? s.serviceId,
        purpose: s.purpose,
        configuration: s.configuration ?? {},
        rationale: s.rationale,
        limitations: s.limitations ?? [],
        alternativeConsidered: s.alternative,
      })),
      assumptions: [
        "Deterministic data-pipeline design (designer LLM unavailable or invalid); services chosen per role with the alternative considered recorded on each component.",
      ],
      missingServicesOrPrices: [],
    } satisfies ArchitectureVariant;
  });
}
