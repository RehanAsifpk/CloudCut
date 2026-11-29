import { findingTopicKey } from "@/lib/dedupe-findings";
import { validateVariantServices } from "@/src/providers/validate-variant";
import { getCatalogueForProvider, getServiceById } from "@/src/providers/load-catalogue";
import { requirementKeyFromFindingTitle } from "@/lib/coverage-gap-findings";
import { selectSku } from "@/src/pricing/engine";
import { resolveByCapabilities } from "@/src/providers/resolve-service-id";
import { findPricing } from "@/src/pricing/load-pricing";
import { buildDataWorkloadContext, primaryTransformComponent } from "@/src/pricing/data-workload";
import { MODELLING_PREFIX } from "@/src/agents/modeling-review-findings";
import {
  componentsWithCapability,
  REQUIREMENT_CAPABILITIES,
  hasDeadLetterSupport,
  hasDurableBuffer,
  variantHasCapability,
  workerComponents,
} from "@/src/providers/service-capabilities";
import type {
  ArchitectureVariant,
  LogicalArchitecture,
  RequirementsModel,
  ReviewFinding,
} from "@/src/types";

export type RevisionAction =
  | {
      type: "add_component";
      logicalComponentId: string;
      serviceId: string;
      purpose: string;
      rationale: string;
      addressingFindingTitle: string;
    }
  | {
      type: "modify_component";
      componentId: string;
      configuration: Record<string, string | number | boolean>;
      addressingFindingTitle: string;
    };

export type RevisionPlan = {
  variantId: string;
  actions: RevisionAction[];
};

export type RevisionEntry = {
  round: number;
  variantId: string;
  findingTitle: string;
  status: "addressed" | "partial" | "unresolved" | "skipped";
  changesApplied: string[];
  verification: string;
};

export type ApplyRevisionResult = {
  variant: ArchitectureVariant;
  appliedDescriptions: string[];
  skippedReasons: string[];
  /** Changes keyed by the finding they address, so verification never credits one finding with another's fix. */
  appliedByFinding: Record<string, string[]>;
};

function findWorkerComponent(variant: ArchitectureVariant) {
  return workerComponents(variant)[0];
}

/** First catalogue service on the provider offering all requested capabilities. */
function catalogueServiceWith(provider: ArchitectureVariant["provider"], capabilities: string[]): string | undefined {
  return getCatalogueForProvider(provider).find((s) => capabilities.every((c) => s.capabilities.includes(c)))?.id;
}

function findingNeedsObservability(finding: ReviewFinding): boolean {
  return /monitor|alert|alarm|observab|logging|tracing/i.test(`${finding.title} ${finding.description}`);
}

function findingNeedsQueue(finding: ReviewFinding): boolean {
  const blob = `${finding.title} ${finding.description} ${finding.recommendation}`.toLowerCase();
  return (
    findingTopicKey(finding) === "async-queue-reliability" ||
    (/queue|dlq|retry|backlog|async/.test(blob) && !/already has/i.test(blob))
  );
}

function findingNeedsWorkerConfig(finding: ReviewFinding): boolean {
  const blob = `${finding.title} ${finding.description}`.toLowerCase();
  return (
    /unspecified|task count|scale|visibility timeout|worker recovery/i.test(blob)
  );
}

function findingNeedsSecrets(finding: ReviewFinding): boolean {
  return (
    findingTopicKey(finding) === "secrets-integrations" ||
    /secret|api key|credential/i.test(finding.title + finding.description)
  );
}

function findingNeedsHighAvailability(finding: ReviewFinding): boolean {
  return /single[- ]zone|single[- ]az|multi[- ]az|zone[- ]redundan|failover|availability target/i.test(
    `${finding.title} ${finding.description} ${finding.recommendation}`,
  );
}

function findingIsBudgetOverrun(finding: ReviewFinding): boolean {
  return /budget|over[- ]?spend|exceeds? .*cost|cost exceeds/i.test(`${finding.title} ${finding.description}`);
}

/** Moves the first SKU-priced component named by the finding (or any) to its cost-conscious SKU. */
function cheaperSkuAction(
  variant: ArchitectureVariant,
  finding: ReviewFinding,
  requirements?: RequirementsModel,
): RevisionAction | undefined {
  const ordered = [
    ...variant.components.filter((c) => finding.affectedComponentIds.includes(c.id)),
    ...variant.components,
  ];
  const workloadSized = buildDataWorkloadContext(requirements?.workloadProfile) !== undefined;
  for (const c of ordered) {
    const pricing = findPricing(variant.provider, c.serviceId);
    const target = pricing?.skuByStrategy?.["cost-conscious"];
    if (!pricing?.skus?.length || !target) {
      continue;
    }
    // Workload-sized SKUs (e.g. a warehouse sized by query concurrency) ignore configured SKUs, so a downsize would not change cost.
    if (workloadSized && pricing.usageKind === "warehouse-provisioned") {
      continue;
    }
    const current = selectSku(pricing, variant.strategy, skuFromConfig(c.configuration));
    const cheaper = pricing.skus.find((s) => s.name === target);
    if (current && cheaper && cheaper.hourlyUsd < current.hourlyUsd) {
      return {
        type: "modify_component",
        componentId: c.id,
        configuration: { sku: cheaper.name },
        addressingFindingTitle: finding.title,
      };
    }
  }
  return undefined;
}

function skuFromConfig(config: Record<string, string | number | boolean> | undefined): string | undefined {
  for (const k of ["sku", "instanceType", "instanceClass", "tier", "size", "nodeType", "plan"]) {
    const v = config?.[k];
    if (typeof v === "string" && v) {
      return v;
    }
  }
  return undefined;
}

/**
 * Targeted fix for a modelling defect: the change must alter exactly what the finding checks
 * (parallelism, lifecycle/retention, failed-record location, missing engine/store). Assumption-only
 * findings (analytics usage, budget fit, wrong volume) have no structural fix and return undefined.
 */
function modellingRevisionAction(
  variant: ArchitectureVariant,
  finding: ReviewFinding,
  requirements: RequirementsModel,
): RevisionAction | undefined {
  const data = buildDataWorkloadContext(requirements.workloadProfile);
  const title = finding.title.toLowerCase();
  if (!data) return undefined;

  if (title.includes("parallelism not set")) {
    const engine = primaryTransformComponent(variant);
    const kind = engine ? findPricing(variant.provider, engine.serviceId)?.usageKind : undefined;
    const needed = data.capacity?.minParallelVcpu?.high;
    if (!engine || !kind || needed === undefined) return undefined;
    const vcpu = Number(engine.configuration?.vcpu) || (kind === "batch-vm" ? 2 : 1);
    const workers = Math.max(2, Math.ceil(needed / 4));
    const configuration: Record<string, string | number | boolean> =
      kind === "etl" && variant.provider === "aws"
        ? { numberOfWorkers: workers, workerType: "G.1X", parallelVcpu: workers * 4 }
        : kind === "etl"
          ? { dataFlowCoreCount: Math.max(8, needed), parallelVcpu: Math.max(8, needed) }
          : kind === "batch-containers"
            ? { maxvCpus: needed, parallelVcpu: needed }
            : kind === "batch-vm"
              ? { nodes: Math.ceil(needed / vcpu), parallelVcpu: Math.ceil(needed / vcpu) * vcpu }
              : kind === "containers"
                ? { parallelism: Math.ceil(needed / vcpu), parallelVcpu: Math.ceil(needed / vcpu) * vcpu }
                : { parallelVcpu: needed };
    return { type: "modify_component", componentId: engine.id, configuration, addressingFindingTitle: finding.title };
  }

  if (title.includes("retention not configured")) {
    const store = variant.components.find((c) => finding.affectedComponentIds.includes(c.id));
    if (!store) return undefined;
    const raw = data.datasets.find((d) => d.kind === "raw");
    const processed = data.datasets.find((d) => d.kind === "processed");
    return {
      type: "modify_component",
      componentId: store.id,
      configuration: {
        lifecycle: `hot 30 d → cool until 90 d → cold; expire raw/ at ${raw?.retentionDays ?? "n/a"} d${processed ? `, processed/ at ${processed.retentionDays} d` : ""}`,
        ...(raw ? { rawRetentionDays: raw.retentionDays } : {}),
        ...(processed ? { processedRetentionDays: processed.retentionDays } : {}),
      },
      addressingFindingTitle: finding.title,
    };
  }

  if (title.includes("no separate location for failed records")) {
    const store = variant.components.find((c) => finding.affectedComponentIds.includes(c.id));
    return store
      ? { type: "modify_component", componentId: store.id, configuration: { failedRecordsPrefix: "failed/" }, addressingFindingTitle: finding.title }
      : undefined;
  }

  if (title.includes("no transform engine") || title.includes("cannot meet the processing window")) {
    const serviceId = catalogueServiceWith(variant.provider, ["etl", "spark"]) ?? catalogueServiceWith(variant.provider, ["spark"]);
    return serviceId
      ? {
          type: "add_component",
          logicalComponentId: "transform-engine",
          serviceId,
          purpose: "Distributed transform engine for the daily batch (clean, validate, transform)",
          rationale: `Added in response to: ${finding.title}`,
          addressingFindingTitle: finding.title,
        }
      : undefined;
  }

  if (title.includes("without object storage")) {
    const serviceId = catalogueServiceWith(variant.provider, ["object-storage"]);
    return serviceId
      ? {
          type: "add_component",
          logicalComponentId: "data-lake",
          serviceId,
          purpose: "Data lake for raw/, processed/ and failed/ data with lifecycle and retention rules",
          rationale: `Added in response to: ${finding.title}`,
          addressingFindingTitle: finding.title,
        }
      : undefined;
  }
  return undefined;
}

export function planRevisionsForVariant(
  variant: ArchitectureVariant,
  findings: ReviewFinding[],
  logical: LogicalArchitecture,
  requirements: RequirementsModel,
): RevisionPlan {
  const actions: RevisionAction[] = [];
  const seenTopics = new Set<string>();

  const candidates = findings.filter(
    (f) =>
      f.severity !== "info" &&
      (f.title.startsWith(MODELLING_PREFIX) ||
        f.reviewer === "reliability" ||
        f.reviewer === "critic" ||
        f.reviewer === "security_reliability" ||
        (f.reviewer === "cost" && findingIsBudgetOverrun(f)) ||
        f.blocksRecommendation),
  );

  for (const finding of candidates) {
    const topic = findingTopicKey(finding);
    if (seenTopics.has(topic)) {
      continue;
    }

    if (finding.title.startsWith(MODELLING_PREFIX)) {
      const action = modellingRevisionAction(variant, finding, requirements);
      if (action) {
        actions.push(action);
        seenTopics.add(topic);
      }
      continue;
    }

    const missingKey = requirementKeyFromFindingTitle(finding.title);
    if (missingKey) {
      const spec = REQUIREMENT_CAPABILITIES[missingKey]!;
      const serviceId = resolveByCapabilities(variant.provider, [spec.met[0]!], variant.strategy);
      if (serviceId && !variant.components.some((c) => c.serviceId === serviceId)) {
        actions.push({
          type: "add_component",
          logicalComponentId: `added-${missingKey}`,
          serviceId,
          purpose: `Provides ${spec.label.toLowerCase()} required by the brief`,
          rationale: `Added in response to: ${finding.title}`,
          addressingFindingTitle: finding.title,
        });
        seenTopics.add(topic);
      }
      continue;
    }

    if (
      findingNeedsQueue(finding) &&
      !hasDurableBuffer(variant) &&
      (requirements.requirements.backgroundJobs ||
        logical.components.some((c) => c.category === "messaging"))
    ) {
      const logicalId =
        logical.components.find((c) => c.category === "messaging")?.id ??
        "background-job-queue";
      const serviceId = catalogueServiceWith(variant.provider, ["queue", "dead-letter"]);
      if (serviceId) {
        actions.push({
          type: "add_component",
          logicalComponentId: logicalId,
          serviceId,
          purpose: "Durable buffer with dead-letter queue between producers and background workers",
          rationale: `Added in response to: ${finding.title}`,
          addressingFindingTitle: finding.title,
        });
        seenTopics.add(topic);
        continue;
      }
    }

    if (findingNeedsQueue(finding) && hasDurableBuffer(variant) && !hasDeadLetterSupport(variant)) {
      const queue = componentsWithCapability(variant, ["queue"])[0];
      if (queue) {
        actions.push({
          type: "modify_component",
          componentId: queue.id,
          configuration: { poisonMessageQueue: true, maxDeliveryAttempts: 5 },
          addressingFindingTitle: finding.title,
        });
        seenTopics.add(topic);
        continue;
      }
    }

    if (findingNeedsWorkerConfig(finding)) {
      const worker = findWorkerComponent(variant);
      if (worker) {
        actions.push({
          type: "modify_component",
          componentId: worker.id,
          configuration: {
            trigger: "queue",
            retryPolicy: "bounded",
            deadLetterHandling: true,
            autoscaleOnQueueDepth: true,
          },
          addressingFindingTitle: finding.title,
        });
        seenTopics.add(`worker-config:${worker.id}`);
        continue;
      }
    }

    if (findingNeedsSecrets(finding) && !variantHasCapability(variant, ["secrets"])) {
      const serviceId = catalogueServiceWith(variant.provider, ["secrets"]);
      if (serviceId) {
        actions.push({
          type: "add_component",
          logicalComponentId: "secrets-store",
          serviceId,
          purpose: "Managed store for third-party API keys and database credentials",
          rationale: `Added in response to: ${finding.title}`,
          addressingFindingTitle: finding.title,
        });
        seenTopics.add("secrets-integrations");
        continue;
      }
    }

    if (findingNeedsObservability(finding) && !variantHasCapability(variant, ["alerting"])) {
      const serviceId = catalogueServiceWith(variant.provider, ["logging", "alerting"]);
      if (serviceId) {
        actions.push({
          type: "add_component",
          logicalComponentId: "observability",
          serviceId,
          purpose: "Centralised logs, metrics and alerts (queue depth, error rate, job failures)",
          rationale: `Added in response to: ${finding.title}`,
          addressingFindingTitle: finding.title,
        });
        seenTopics.add(topic);
        continue;
      }
    }

    if (findingNeedsHighAvailability(finding)) {
      const db = componentsWithCapability(variant, ["relational-db"]).find(
        (c) =>
          !getServiceById(variant.provider, c.serviceId)?.capabilities.includes("serverless-db") &&
          !["multiAz", "zoneRedundant", "highAvailability"].some((k) => c.configuration?.[k] === true),
      );
      if (db) {
        actions.push({
          type: "modify_component",
          componentId: db.id,
          configuration: variant.provider === "aws" ? { multiAz: true } : { zoneRedundant: true },
          addressingFindingTitle: finding.title,
        });
        seenTopics.add(topic);
        continue;
      }
    }

    if (findingIsBudgetOverrun(finding)) {
      const downsized = cheaperSkuAction(variant, finding, requirements);
      if (downsized) {
        actions.push(downsized);
        seenTopics.add(topic);
        continue;
      }
    }

    if (findingNeedsSecrets(finding)) {
      const target =
        workerComponents(variant)[0] ??
        componentsWithCapability(variant, ["http-api"])[0] ??
        variant.components[0];
      if (target) {
        actions.push({
          type: "modify_component",
          componentId: target.id,
          configuration: {
            secretsFromManagedStore: true,
            leastPrivilegeCredentials: true,
          },
          addressingFindingTitle: finding.title,
        });
        seenTopics.add("secrets-integrations");
      }
    }
  }

  return { variantId: variant.id, actions };
}

export function applyRevisionPlan(
  variant: ArchitectureVariant,
  plan: RevisionPlan,
): ApplyRevisionResult {
  let next: ArchitectureVariant = {
    ...variant,
    components: variant.components.map((c) => ({ ...c, configuration: { ...c.configuration } })),
    assumptions: [...variant.assumptions],
  };
  const appliedDescriptions: string[] = [];
  const appliedDescriptionSet = new Set<string>();
  const skippedReasons: string[] = [];
  const appliedByFinding: Record<string, string[]> = {};
  let currentFinding = "";

  const recordChange = (line: string) => {
    (appliedByFinding[currentFinding] ??= []).push(line);
    if (appliedDescriptionSet.has(line)) {
      return;
    }
    appliedDescriptionSet.add(line);
    appliedDescriptions.push(line);
  };

  for (const action of plan.actions) {
    currentFinding = action.addressingFindingTitle;
    if (action.type === "add_component") {
      if (next.components.some((c) => c.logicalComponentId === action.logicalComponentId)) {
        skippedReasons.push(
          `Skipped add ${action.logicalComponentId}: logical slot already mapped.`,
        );
        continue;
      }
      if (next.components.some((c) => c.serviceId === action.serviceId)) {
        skippedReasons.push(
          `Skipped add ${action.serviceId}: service already present.`,
        );
        continue;
      }
      const known = getServiceById(next.provider, action.serviceId);
      if (!known) {
        skippedReasons.push(`Skipped add ${action.serviceId}: not in catalogue.`);
        continue;
      }
      const newId = `${next.id}-rev-${next.components.length + 1}`;
      next.components.push({
        id: newId,
        logicalComponentId: action.logicalComponentId,
        serviceId: action.serviceId,
        serviceName: known.displayName,
        purpose: action.purpose,
        configuration: {},
        rationale: action.rationale,
        limitations: [],
      });
      recordChange(`Added ${known.displayName} (${action.logicalComponentId})`);
      continue;
    }

    if (action.type === "modify_component") {
      const idx = next.components.findIndex((c) => c.id === action.componentId);
      if (idx < 0) {
        skippedReasons.push(`Component ${action.componentId} not found for modify.`);
        continue;
      }
      const comp = next.components[idx]!;
      next.components[idx] = {
        ...comp,
        configuration: { ...comp.configuration, ...action.configuration },
        rationale: `${comp.rationale} Revised: ${action.addressingFindingTitle}.`,
      };
      recordChange(
        `Updated configuration on ${comp.serviceName} (${Object.keys(action.configuration).join(", ")})`,
      );
    }
  }

  if (appliedDescriptions.length > 0) {
    next.assumptions.push(
      `Architecture revision applied ${appliedDescriptions.length} change(s) from review findings.`,
    );
    next.summary = `${next.summary} (revised after critic/reliability feedback)`.slice(0, 500);
  }

  next = validateVariantServices(next);
  return { variant: next, appliedDescriptions, skippedReasons, appliedByFinding };
}

export function verifyFindingAfterRevision(input: {
  findingTitle: string;
  topicBefore: string;
  findingsAfter: ReviewFinding[];
  appliedDescriptions: string[];
  skippedReasons: string[];
}): RevisionEntry["status"] {
  if (input.appliedDescriptions.length === 0) {
    return input.skippedReasons.length > 0 ? "skipped" : "unresolved";
  }

  const stillPresent = input.findingsAfter.some(
    (f) =>
      findingTopicKey(f) === input.topicBefore ||
      f.title.toLowerCase() === input.findingTitle.toLowerCase(),
  );

  if (!stillPresent) {
    return "addressed";
  }
  if (input.appliedDescriptions.length > 0) {
    return "partial";
  }
  return "unresolved";
}

export function buildRevisionVerification(
  status: RevisionEntry["status"],
  applied: string[],
  findingsAfter: ReviewFinding[],
  findingTitle: string,
): string {
  if (status === "addressed") {
    return `Re-review did not repeat “${findingTitle}”. Changes: ${applied.join("; ") || "n/a"}.`;
  }
  if (status === "partial") {
    const related = findingsAfter.find((f) =>
      f.title.toLowerCase().includes(findingTitle.slice(0, 20).toLowerCase()),
    );
    return `Changes applied (${applied.join("; ")}), but related feedback remains: ${related?.title ?? findingTitle}.`;
  }
  if (status === "skipped") {
    return `No catalogue-safe change applied; original finding may already be mitigated or not actionable.`;
  }
  return `Finding still reported after revision; may require broader redesign.`;
}