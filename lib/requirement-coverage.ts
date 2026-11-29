import { getServiceById } from "@/src/providers/load-catalogue";
import {
  componentsWithCapability,
  enabledRequirementKeys,
  REQUIREMENT_CAPABILITIES,
  variantHasCapability,
  workerComponents,
} from "@/src/providers/service-capabilities";
import type {
  ArchitectureVariant,
  LogicalArchitecture,
  RequirementsModel,
} from "@/src/types";

import {
  explicitRequirementAlreadyCovered,
  volumeCoverageRows,
} from "./volume-requirement-coverage";

export type CoverageRow = {
  requirement: string;
  status: "met" | "partially_met" | "not_met" | "unknown";
  explanation: string;
};

function evidence(variant: ArchitectureVariant, capabilities: string[]): string {
  return componentsWithCapability(variant, capabilities)
    .map((c) => {
      const caps = (getServiceById(variant.provider, c.serviceId)?.capabilities ?? []).filter((x) =>
        capabilities.includes(x),
      );
      return `${c.serviceName} (${caps.join(", ")})`;
    })
    .slice(0, 3)
    .join("; ");
}

function capabilityRow(variant: ArchitectureVariant, key: string): CoverageRow {
  const rule = REQUIREMENT_CAPABILITIES[key]!;
  if (variantHasCapability(variant, rule.met)) {
    return {
      requirement: rule.label,
      status: "met",
      explanation: `Provided by ${evidence(variant, rule.met)}.`,
    };
  }
  if (rule.partial && variantHasCapability(variant, rule.partial)) {
    return {
      requirement: rule.label,
      status: "partially_met",
      explanation: `Only partially covered by ${evidence(variant, rule.partial)}; no service with ${rule.met.join(" / ")} capability is mapped.`,
    };
  }
  return {
    requirement: rule.label,
    status: "not_met",
    explanation: `No mapped service provides ${rule.met.join(" / ")}.`,
  };
}

function backgroundJobsRow(variant: ArchitectureVariant): CoverageRow {
  const label = REQUIREMENT_CAPABILITIES.backgroundJobs!.label;
  const workers = workerComponents(variant);
  const triggers = componentsWithCapability(variant, ["queue", "scheduler", "event-bus", "stream-ingestion"]);
  if (workers.length > 0) {
    const selfTriggered = workers.some((w) =>
      (getServiceById(variant.provider, w.serviceId)?.capabilities ?? []).some((c) => c === "event-triggers" || c === "scheduler"),
    );
    const triggerText =
      triggers.length > 0
        ? `triggered via ${triggers.map((t) => t.serviceName).join(", ")}`
        : selfTriggered
          ? "using the service's native event/timer triggers"
          : "trigger source not mapped";
    return {
      requirement: label,
      status: triggers.length > 0 || selfTriggered ? "met" : "partially_met",
      explanation: `Worker role assigned to ${workers.map((w) => w.serviceName).join(", ")}, ${triggerText}.`,
    };
  }
  const capable = componentsWithCapability(variant, ["async-worker", "batch-jobs"]);
  if (capable.length > 0) {
    return {
      requirement: label,
      status: "partially_met",
      explanation: `${capable.map((c) => c.serviceName).join(", ")} can run background work, but no component is assigned a worker/job role.`,
    };
  }
  return { requirement: label, status: "not_met", explanation: "No compute service capable of background processing is mapped." };
}

function paymentRow(variant: ArchitectureVariant): CoverageRow {
  const api = variantHasCapability(variant, ["http-api"]);
  const secrets = variantHasCapability(variant, ["secrets"]);
  return {
    requirement: "Payment processing",
    status: api ? "partially_met" : "not_met",
    explanation: api
      ? `Payments are handled by an external provider (e.g. Stripe) called from the API tier${secrets ? "; provider keys can live in the mapped secrets store" : "; no secrets store is mapped for provider keys"}. PCI scope is not validated.`
      : "No API tier to integrate an external payment provider.",
  };
}

function mapLogicalComponents(
  variant: ArchitectureVariant,
  logical: LogicalArchitecture,
): CoverageRow[] {
  return logical.components.map((comp) => {
    const mapped = variant.components.filter((c) => c.logicalComponentId === comp.id);
    return {
      requirement: `Logical: ${comp.name}`,
      status: mapped.length > 0 ? "met" : "not_met",
      explanation:
        mapped.length > 0
          ? `Mapped to ${mapped.map((m) => m.serviceName).join(", ")} for “${comp.responsibility}”.`
          : `No cloud service mapped for logical component ${comp.id}.`,
    };
  });
}

const STOP_WORDS = new Set(["should", "must", "system", "support", "using", "their", "which", "about", "would", "there", "these", "those", "every"]);

function explicitRequirementRow(variant: ArchitectureVariant, explicit: string): CoverageRow {
  const words = explicit
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter((w) => w.length > 4 && !STOP_WORDS.has(w));
  const corpus = variant.components
    .map((c) => {
      const svc = getServiceById(variant.provider, c.serviceId);
      return `${c.purpose} ${c.rationale} ${c.logicalComponentId} ${svc?.capabilities.join(" ") ?? ""} ${svc?.typicalUseCases.join(" ") ?? ""}`;
    })
    .join(" ")
    .toLowerCase();
  const hits = words.filter((w) => corpus.includes(w));
  const ratio = words.length > 0 ? hits.length / words.length : 0;
  return {
    requirement: `Stated: ${explicit}`,
    status: ratio >= 0.5 ? "met" : ratio > 0 ? "partially_met" : "unknown",
    explanation:
      ratio >= 0.5
        ? `Component purposes/capabilities reference: ${hits.slice(0, 4).join(", ")}.`
        : ratio > 0
          ? `Some terms mapped (${hits.slice(0, 3).join(", ")}); verify the remaining scope manually.`
          : "Could not verify mapping — review component rationales.",
  };
}

export function buildRequirementsCoverage(
  requirements: RequirementsModel,
  variant: ArchitectureVariant,
  logical?: LogicalArchitecture,
): CoverageRow[] {
  const rows: CoverageRow[] = [];

  for (const key of enabledRequirementKeys(requirements)) {
    if (key === "backgroundJobs") {
      rows.push(backgroundJobsRow(variant));
    } else {
      rows.push(capabilityRow(variant, key));
    }
  }
  if (requirements.requirements?.paymentProcessing) {
    rows.push(paymentRow(variant));
  }

  rows.unshift(...volumeCoverageRows(requirements, variant));

  if (requirements.explicitRequirements?.length) {
    for (const explicit of requirements.explicitRequirements.slice(0, 8)) {
      if (explicitRequirementAlreadyCovered(explicit, requirements)) {
        continue;
      }
      rows.push(explicitRequirementRow(variant, explicit));
    }
  }

  if (logical?.components.length) {
    rows.push(...mapLogicalComponents(variant, logical));
  }

  if (rows.length === 0) {
    rows.push({
      requirement: "Project scope",
      status: variant.components.length >= 3 ? "met" : "partially_met",
      explanation: `${variant.components.length} mapped cloud services.`,
    });
  }

  return rows;
}

export function coverageScore(rows: CoverageRow[]): number {
  if (rows.length === 0) {
    return 50;
  }
  let points = 0;
  for (const row of rows) {
    if (row.status === "met") {
      points += 100;
    } else if (row.status === "partially_met") {
      points += 65;
    } else if (row.status === "unknown") {
      points += 55;
    }
  }
  return Math.round(points / rows.length);
}
