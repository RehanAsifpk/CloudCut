import {
  componentHasCapability,
  serviceTier,
  workerComponents,
} from "@/src/providers/service-capabilities";
import type { ArchitectureVariant, LogicalArchitecture } from "@/src/types";

export type FlowDiagramNode = {
  id: string;
  label: string;
  tier: number;
  subtitle?: string;
};

export type FlowDiagramEdge = {
  from: string;
  to: string;
  label?: string;
};

export type FlowDiagramModel = {
  nodes: FlowDiagramNode[];
  edges: FlowDiagramEdge[];
};

function tierForComponent(
  variant: ArchitectureVariant,
  component: ArchitectureVariant["components"][number],
): number {
  if (/^(users?|external|integration)/i.test(component.logicalComponentId)) {
    return 0;
  }
  if (componentHasCapability(variant.provider, component, ["transactional-email", "mobile-push", "sms"])) {
    return 7;
  }
  switch (serviceTier(variant.provider, component.serviceId)) {
    case "edge":
    case "identity":
      return 1;
    case "compute":
      return workerComponents(variant).some((w) => w.id === component.id) ? 4 : 2;
    case "messaging":
      return 3;
    case "ai":
      return 4;
    case "data":
      return 5;
    case "storage":
      return 6;
    case "observability":
    case "security":
      return 8;
    default:
      return 3;
  }
}

function sanitizeMermaidId(value: string): string {
  return value.replace(/[^a-zA-Z0-9_]/g, "_");
}

export function buildVariantFlowDiagram(
  variant: ArchitectureVariant,
  logical?: LogicalArchitecture,
): FlowDiagramModel {
  const nodes: FlowDiagramNode[] = variant.components.map((c) => ({
    id: sanitizeMermaidId(c.id),
    label: c.serviceName,
    subtitle: c.logicalComponentId,
    tier: tierForComponent(variant, c),
  }));

  const logicalToNode = new Map<string, string>();
  for (const c of variant.components) {
    logicalToNode.set(c.logicalComponentId, sanitizeMermaidId(c.id));
    logicalToNode.set(c.id, sanitizeMermaidId(c.id));
  }

  const edges: FlowDiagramEdge[] = [];
  const edgeKey = new Set<string>();

  const addEdge = (from: string, to: string, label?: string) => {
    if (from === to) {
      return;
    }
    const key = `${from}->${to}:${label ?? ""}`;
    if (edgeKey.has(key)) {
      return;
    }
    edgeKey.add(key);
    edges.push({ from, to, label });
  };

  if (logical?.flows.length) {
    for (const flow of logical.flows) {
      const from = logicalToNode.get(flow.from);
      const to = logicalToNode.get(flow.to);
      if (from && to) {
        addEdge(from, to, flow.description.slice(0, 48));
      }
    }
  }

  const sorted = [...nodes].sort((a, b) => a.tier - b.tier || a.label.localeCompare(b.label));

  if (edges.length === 0 && nodes.length > 1) {
    for (let i = 0; i < sorted.length - 1; i++) {
      addEdge(sorted[i]!.id, sorted[i + 1]!.id);
    }
  }

  const linked = new Set<string>();
  for (const e of edges) {
    linked.add(e.from);
    linked.add(e.to);
  }
  let anchor = sorted.find((n) => linked.has(n.id))?.id;
  for (const node of sorted) {
    if (linked.has(node.id)) {
      anchor = node.id;
      continue;
    }
    if (anchor) {
      addEdge(anchor, node.id, "related");
      anchor = node.id;
      linked.add(node.id);
    }
  }

  if (nodes.length > 0 && !nodes.some((n) => n.tier === 0)) {
    nodes.unshift({
      id: "external_clients",
      label: "External clients / APIs",
      tier: 0,
    });
    const first = [...nodes]
      .filter((n) => n.id !== "external_clients")
      .sort((a, b) => a.tier - b.tier)[0];
    if (first) {
      addEdge("external_clients", first.id, "requests");
    }
  }

  return { nodes, edges };
}

export function flowDiagramToMermaid(model: FlowDiagramModel): string {
  const lines = ["flowchart LR"];
  for (const node of model.nodes) {
    const label = node.subtitle
      ? `${node.label}<br/><small>${node.subtitle}</small>`
      : node.label;
    lines.push(`  ${node.id}["${label.replace(/"/g, "'")}"]`);
  }
  for (const edge of model.edges) {
    const mid = edge.label ? `|${edge.label.replace(/"/g, "'")}|` : "";
    lines.push(`  ${edge.from} -->${mid} ${edge.to}`);
  }
  return lines.join("\n");
}