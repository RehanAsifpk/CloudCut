import { z } from "zod";

import { logicalArchitectureSchema } from "./domains";
import {
  arrayifyStrings,
  asString,
  pickEnum,
  slugify,
  unwrapEnvelope,
} from "./llm-coerce-utils";

const CATEGORIES = [
  "frontend",
  "compute",
  "database",
  "storage",
  "network",
  "messaging",
  "identity",
  "observability",
  "external",
] as const;

type Category = (typeof CATEGORIES)[number];

const CATEGORY_ALIASES: Record<string, Category> = {
  frontend: "frontend",
  web: "frontend",
  ui: "frontend",
  client: "frontend",
  compute: "compute",
  api: "compute",
  backend: "compute",
  service: "compute",
  application: "compute",
  database: "database",
  db: "database",
  datastore: "database",
  cache: "database",
  storage: "storage",
  object: "storage",
  blob: "storage",
  network: "network",
  cdn: "network",
  gateway: "network",
  loadbalancer: "network",
  messaging: "messaging",
  queue: "messaging",
  event: "messaging",
  email: "messaging",
  notification: "messaging",
  identity: "identity",
  auth: "identity",
  authentication: "identity",
  iam: "identity",
  observability: "observability",
  monitoring: "observability",
  logging: "observability",
  metrics: "observability",
  external: "external",
  thirdparty: "external",
  payment: "external",
  payments: "external",
};

function mapCategory(value: unknown): Category {
  const raw = asString(value).toLowerCase().replace(/\s+/g, "");
  if (raw in CATEGORY_ALIASES) {
    return CATEGORY_ALIASES[raw] ?? "compute";
  }
  return pickEnum(value, CATEGORIES, "compute");
}

function normalizeComponent(
  raw: unknown,
  index: number,
): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const c = raw as Record<string, unknown>;

  const name = asString(
    c.name ?? c.componentName ?? c.component ?? c.title ?? c.label,
    `Component ${index + 1}`,
  );
  const id = asString(c.id ?? c.componentId ?? c.key ?? c.identifier, slugify(name));
  const responsibility = asString(
    c.responsibility ?? c.role ?? c.purpose ?? c.description ?? c.function,
    name,
  );
  const category = mapCategory(c.category ?? c.type ?? c.layer ?? c.kind);
  const dependsOn = arrayifyStrings(
    c.dependsOn ?? c.dependencies ?? c.depends_on ?? c.deps,
  );

  return {
    id,
    name,
    responsibility,
    category,
    dependsOn,
    dataHandled: asString(c.dataHandled ?? c.data, "") || undefined,
    scalingNeeds: asString(c.scalingNeeds ?? c.scaling, "") || undefined,
    capabilityNeeds: (() => {
      const caps = arrayifyStrings(c.capabilityNeeds ?? c.capabilities ?? c.needs).map((s) =>
        s.toLowerCase().trim().replace(/\s+/g, "-"),
      );
      return caps.length > 0 ? caps : undefined;
    })(),
  };
}

function normalizeFlow(raw: unknown, index: number): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const f = raw as Record<string, unknown>;
  const from = asString(f.from ?? f.source ?? f.src ?? f.start, "");
  const to = asString(f.to ?? f.target ?? f.dest ?? f.destination ?? f.end, "");
  const description = asString(
    f.description ?? f.label ?? f.name ?? f.purpose,
    `Flow ${index + 1}`,
  );

  if (!from || !to) {
    return null;
  }

  return { from, to, description };
}

export function preprocessLogicalArchitecture(input: unknown): unknown {
  const root = unwrapEnvelope(input, [
    "logicalArchitecture",
    "logical_architecture",
    "architecture",
  ]);

  if (!root || typeof root !== "object") {
    return root;
  }

  const obj = { ...(root as Record<string, unknown>) };
  const componentsRaw = obj.components ?? obj.logicalComponents ?? obj.services;
  const components: Record<string, unknown>[] = [];

  if (Array.isArray(componentsRaw)) {
    for (let i = 0; i < componentsRaw.length; i += 1) {
      const normalized = normalizeComponent(componentsRaw[i], i);
      if (normalized) {
        components.push(normalized);
      }
    }
  }

  const flowsRaw = obj.flows ?? obj.dataFlows ?? obj.connections;
  const flows: Record<string, unknown>[] = [];
  if (Array.isArray(flowsRaw)) {
    for (let i = 0; i < flowsRaw.length; i += 1) {
      const normalized = normalizeFlow(flowsRaw[i], i);
      if (normalized) {
        flows.push(normalized);
      }
    }
  }

  if (components.length === 0) {
    components.push({
      id: "client-surface",
      name: "Client surface",
      responsibility: "User or operator interface when a frontend is required",
      category: "frontend",
      dependsOn: [],
    });
    components.push({
      id: "api-backend",
      name: "Application API",
      responsibility: "Core business APIs and orchestration",
      category: "compute",
      dependsOn: ["client-surface"],
    });
  }

  return {
    summary: asString(obj.summary ?? obj.overview ?? obj.description, "Logical architecture proposal"),
    components,
    flows,
    unresolvedDesignQuestions: arrayifyStrings(
      obj.unresolvedDesignQuestions ?? obj.openQuestions ?? obj.questions,
    ),
  };
}

export const logicalArchitectureFromLlmSchema = z.preprocess(
  preprocessLogicalArchitecture,
  logicalArchitectureSchema,
);