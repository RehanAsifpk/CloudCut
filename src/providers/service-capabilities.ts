import type { ArchitectureVariant, Provider, RequirementsModel } from "@/src/types";

import { getServiceById } from "./load-catalogue";

type VariantComponent = ArchitectureVariant["components"][number];

/** Capability tags that satisfy each requirement flag (any one tag suffices). */
export const REQUIREMENT_CAPABILITIES: Record<string, { label: string; met: string[]; partial?: string[] }> = {
  frontend: { label: "User-facing frontend", met: ["static-site", "web-hosting", "cdn"], partial: ["http-api"] },
  apiBackend: { label: "API / backend compute", met: ["http-api"] },
  relationalDatabase: { label: "Relational datastore", met: ["relational-db"], partial: ["document-db", "key-value"] },
  objectStorage: { label: "Object / file storage", met: ["object-storage"], partial: ["file-share"] },
  authentication: { label: "Authentication & identity", met: ["user-auth"] },
  backgroundJobs: { label: "Background jobs & workers", met: ["async-worker", "batch-jobs"] },
  notifications: { label: "Notifications (email/SMS/push)", met: ["transactional-email", "sms", "mobile-push", "notifications"] },
  caching: { label: "Caching layer", met: ["cache"], partial: ["edge-cache"] },
  analytics: { label: "Analytics / reporting", met: ["sql-on-files", "data-warehouse", "stream-processing", "bi"], partial: ["logging", "metrics", "log-analytics"] },
  scheduledJobs: { label: "Scheduled jobs", met: ["scheduler"] },
  workflowOrchestration: { label: "Multi-step workflow orchestration", met: ["workflow"] },
  realtime: { label: "Real-time updates", met: ["websocket", "realtime"] },
  streamingIngestion: { label: "Streaming ingestion", met: ["stream-ingestion"] },
  batchDataProcessing: { label: "Batch data processing / ETL", met: ["etl", "spark", "batch-jobs"], partial: ["async-worker"] },
  search: { label: "Search", met: ["full-text-search", "vector-search"] },
  aiMl: { label: "AI / ML processing", met: ["llm", "ml-hosting", "ocr", "document-extraction", "image-analysis", "nlp", "speech-to-text"] },
  fileProcessing: { label: "File ingestion & processing", met: ["object-storage"] },
};

export function serviceCapabilities(provider: Provider, serviceId: string): string[] {
  return getServiceById(provider, serviceId)?.capabilities ?? [];
}

export function componentHasCapability(
  provider: Provider,
  component: Pick<VariantComponent, "serviceId">,
  capabilities: string[],
): boolean {
  const caps = serviceCapabilities(provider, component.serviceId);
  return capabilities.some((c) => caps.includes(c));
}

export function componentsWithCapability(
  variant: ArchitectureVariant,
  capabilities: string[],
): VariantComponent[] {
  return variant.components.filter((c) => componentHasCapability(variant.provider, c, capabilities));
}

export function variantHasCapability(variant: ArchitectureVariant, capabilities: string[]): boolean {
  return componentsWithCapability(variant, capabilities).length > 0;
}

/** Components acting as background workers: async-capable compute whose role text indicates job processing. */
export function workerComponents(variant: ArchitectureVariant): VariantComponent[] {
  return componentsWithCapability(variant, ["async-worker", "batch-jobs"]).filter((c) =>
    /worker|job|background|consum|process|pipeline|batch|etl|enrich|async|schedul|ingest/i.test(
      `${c.logicalComponentId} ${c.purpose} ${c.serviceName}`,
    ),
  );
}

export function hasDurableBuffer(variant: ArchitectureVariant): boolean {
  return variantHasCapability(variant, ["queue", "stream-ingestion", "kafka"]);
}

export function hasDeadLetterSupport(variant: ArchitectureVariant): boolean {
  return variantHasCapability(variant, ["dead-letter"]);
}

export function hasRelationalDb(variant: ArchitectureVariant): boolean {
  return variantHasCapability(variant, ["relational-db"]);
}

export function hasAlwaysOnCompute(variant: ArchitectureVariant): boolean {
  return variant.components.some((c) => {
    const svc = getServiceById(variant.provider, c.serviceId);
    return svc?.category === "compute" && (svc.costModel === "always-on" || svc.costModel === "always-on-or-scaled");
  });
}

/** Requirement keys enabled in the model, including optional capability flags. */
export function enabledRequirementKeys(requirements: RequirementsModel): string[] {
  const flags = (requirements.requirements ?? {}) as Record<string, boolean | undefined>;
  return Object.keys(REQUIREMENT_CAPABILITIES).filter((k) => flags[k] === true);
}

/** Diagram tier derived from service category/capabilities. */
export function serviceTier(
  provider: Provider,
  serviceId: string,
): "edge" | "identity" | "compute" | "messaging" | "data" | "storage" | "observability" | "ai" | "security" {
  const svc = getServiceById(provider, serviceId);
  if (!svc) return "compute";
  const caps = svc.capabilities;
  if (svc.category === "observability") return "observability";
  if (svc.category === "identity") return "identity";
  if (svc.category === "security") return "security";
  if (svc.category === "ai") return "ai";
  if (svc.category === "frontend" || caps.includes("cdn") || caps.includes("api-gateway") || caps.includes("load-balancer") || caps.includes("dns")) return "edge";
  if (svc.category === "messaging" || svc.category === "integration") return "messaging";
  if (svc.category === "database" || svc.category === "analytics") return "data";
  if (svc.category === "storage") return "storage";
  return "compute";
}
