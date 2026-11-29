import { getServiceById } from "@/src/providers/load-catalogue";
import {
  componentsWithCapability,
  hasDurableBuffer,
  variantHasCapability,
  workerComponents,
} from "@/src/providers/service-capabilities";
import type { ArchitectureVariant, RequirementsModel, ReviewFinding } from "@/src/types";

function configured(c: ArchitectureVariant["components"][number], keys: string[]): boolean {
  return keys.some((k) => {
    const v = c.configuration?.[k];
    return v === true || (typeof v === "string" && v.length > 0) || (typeof v === "number" && v > 0);
  });
}

function availabilityAtLeast(requirements: RequirementsModel | undefined, target: number): boolean {
  const raw = requirements?.workload.availabilityTarget ?? "";
  const n = Number(raw.replace(/[^0-9.]/g, ""));
  return Number.isFinite(n) && n >= target;
}

/** Deterministic reliability findings grounded in the variant's actual services and configuration. */
export function buildReliabilityReviewFindings(
  variant: ArchitectureVariant,
  requirements?: RequirementsModel,
): ReviewFinding[] {
  const findings: ReviewFinding[] = [];
  const queues = componentsWithCapability(variant, ["queue"]);
  const workers = workerComponents(variant);

  for (const q of queues.slice(0, 1)) {
    const caps = getServiceById(variant.provider, q.serviceId)?.capabilities ?? [];
    const dlqConfigured = configured(q, ["deadLetterQueue", "deadLetterHandling", "poisonMessageQueue", "maxDeliveryAttempts", "maxReceiveCount"]);
    if (!caps.includes("dead-letter") && !dlqConfigured) {
      findings.push({
        reviewer: "reliability",
        severity: "medium",
        title: `${q.serviceName} has no managed dead-letter queue`,
        description: `${q.serviceName} does not dead-letter poison messages natively; failed work items can be retried forever or silently dropped.`,
        affectedComponentIds: [q.id],
        evidenceOrReasoning: `Catalogue capabilities for ${q.serviceId}: ${caps.join(", ")} (no dead-letter).`,
        recommendation: "Route repeatedly failing messages to a poison queue with an alert, or use a broker with built-in DLQ.",
        blocksRecommendation: false,
      });
    } else if (!dlqConfigured) {
      findings.push({
        reviewer: "reliability",
        severity: "medium",
        title: `Retry and dead-letter policy not defined on ${q.serviceName}`,
        description: `${q.serviceName} supports dead-lettering, but max delivery attempts, visibility/lock timeout and DLQ alarms are not configured for the consumers${workers.length ? ` (${workers.map((w) => w.serviceName).join(", ")})` : ""}.`,
        affectedComponentIds: [q.id, ...workers.map((w) => w.id)].slice(0, 3),
        evidenceOrReasoning: `No deadLetter/maxDeliveryAttempts configuration on component ${q.id}.`,
        recommendation: "Set max delivery attempts (3-5), a visibility timeout above worker duration, idempotent consumers and an alarm on DLQ depth.",
        blocksRecommendation: false,
      });
    }
  }

  const orchestratedBatch =
    requirements?.workloadProfile?.quantities.some((q) => q.key === "dataIngestDaily") === true &&
    variantHasCapability(variant, ["workflow"]) &&
    variantHasCapability(variant, ["object-storage"]);
  if (workers.length > 0 && !hasDurableBuffer(variant) && !orchestratedBatch) {
    const selfTriggered = workers.filter((w) =>
      (getServiceById(variant.provider, w.serviceId)?.capabilities ?? []).includes("scheduler"),
    );
    if (selfTriggered.length < workers.length) {
      findings.push({
        reviewer: "reliability",
        severity: "medium",
        title: "Background work is not buffered by a durable queue",
        description: `${workers.map((w) => w.serviceName).join(", ")} process work without a queue or stream in front, so a crash or deploy mid-batch can lose in-flight items and there is no backpressure.`,
        affectedComponentIds: workers.map((w) => w.id).slice(0, 2),
        evidenceOrReasoning: "No service with queue/stream capability is mapped in this variant.",
        recommendation: "Put a durable queue with dead-lettering between producers and workers, or persist job state before processing.",
        blocksRecommendation: false,
      });
    }
  }

  const relational = componentsWithCapability(variant, ["relational-db"]).filter(
    (c) => !(getServiceById(variant.provider, c.serviceId)?.capabilities ?? []).includes("serverless-db"),
  );
  for (const db of relational.slice(0, 1)) {
    const ha = configured(db, ["multiAz", "multiAZ", "highAvailability", "zoneRedundant", "ha"]) || variant.strategy === "scalability-focused";
    if (!ha && availabilityAtLeast(requirements, 99.9)) {
      findings.push({
        reviewer: "reliability",
        severity: "medium",
        title: `Single-zone ${db.serviceName} vs ${requirements?.workload.availabilityTarget} availability target`,
        description: `A single-zone instance has no automatic failover; zone or host failures cause minutes-to-hours of downtime, which conflicts with the stated availability target.`,
        affectedComponentIds: [db.id],
        evidenceOrReasoning: `No multiAz/highAvailability configuration on ${db.id}; target ${requirements?.workload.availabilityTarget}.`,
        recommendation: "Enable Multi-AZ / zone-redundant HA (roughly doubles database cost) or document an RTO that accepts single-zone risk.",
        blocksRecommendation: false,
      });
    } else if (!ha) {
      findings.push({
        reviewer: "reliability",
        severity: "low",
        title: `${db.serviceName} restore path should be tested`,
        description: "Single-zone database relies on automated backups for recovery; RPO/RTO are not defined.",
        affectedComponentIds: [db.id],
        evidenceOrReasoning: `Single-zone relational store ${db.serviceId}.`,
        recommendation: "Keep 7+ days of automated backups with point-in-time restore and rehearse a restore.",
        blocksRecommendation: false,
      });
    }
  }

  if (!variantHasCapability(variant, ["alerting"]) && variant.components.length >= 3) {
    findings.push({
      reviewer: "reliability",
      severity: "medium",
      title: "No monitoring or alerting service mapped",
      description: "Without alerts on error rates, queue depth or job failures, outages and silent processing gaps go unnoticed.",
      affectedComponentIds: variant.components.map((c) => c.id).slice(0, 3),
      evidenceOrReasoning: "No service with alerting capability in the variant.",
      recommendation: `Add ${variant.provider === "aws" ? "Amazon CloudWatch" : "Azure Monitor"} alarms for 5xx rate, queue/DLQ depth and job failures.`,
      blocksRecommendation: false,
    });
  }

  if ((requirements?.integrations?.length ?? 0) > 0 && !variantHasCapability(variant, ["secrets"])) {
    findings.push({
      reviewer: "security_reliability",
      severity: "medium",
      title: "Third-party API credentials have no managed secrets store",
      description: `Integrations (${requirements!.integrations!.slice(0, 3).join(", ")}) need API keys, but no secrets service is mapped, so keys end up in app settings or code.`,
      affectedComponentIds: (workers.length ? workers : variant.components).map((c) => c.id).slice(0, 2),
      evidenceOrReasoning: "No service with secrets capability in the variant.",
      recommendation: `Store keys in ${variant.provider === "aws" ? "AWS Secrets Manager" : "Azure Key Vault"} and grant access via role/managed identity.`,
      blocksRecommendation: false,
    });
  }

  return findings;
}
