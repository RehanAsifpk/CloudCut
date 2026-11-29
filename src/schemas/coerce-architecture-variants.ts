import { z } from "zod";

import { architectureVariantSchema, providerSchema } from "./domains";
import { providerDesignResponseSchema } from "./agent-outputs";
import { resolveServiceId } from "@/src/providers/resolve-service-id";
import type { Provider } from "@/src/types";

import {
  arrayifyStrings,
  asString,
  pickEnum,
  slugify,
  unwrapEnvelope,
} from "./llm-coerce-utils";

const STRATEGIES = [
  "balanced",
  "cost-conscious",
  "serverless",
  "scalability-focused",
] as const;

function mapStrategy(value: unknown): (typeof STRATEGIES)[number] {
  const raw = asString(value).toLowerCase();
  if (raw.includes("cost")) {
    return "cost-conscious";
  }
  if (
    raw.includes("scalability") ||
    raw.includes("scale") ||
    raw.includes("growth")
  ) {
    return "scalability-focused";
  }
  if (raw.includes("serverless") || raw.includes("lambda")) {
    return "serverless";
  }
  return pickEnum(value, STRATEGIES, "balanced");
}

function serviceHintsFromComponent(c: Record<string, unknown>): string[] {
  const nested =
    c.service && typeof c.service === "object"
      ? (c.service as Record<string, unknown>)
      : null;

  return [
    asString(c.serviceId),
    asString(c.service_id),
    asString(c.catalogueId),
    asString(c.id),
    asString(c.serviceName),
    asString(c.service),
    asString(c.name),
    nested ? asString(nested.id) : "",
    nested ? asString(nested.serviceId) : "",
    nested ? asString(nested.displayName) : "",
  ].filter(Boolean);
}

function normalizeVariantComponent(
  raw: unknown,
  index: number,
  variantId: string,
  provider: Provider,
): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const c = raw as Record<string, unknown>;

  const categoryHint = asString(c.category ?? c.type ?? c.layer, "");
  const serviceId =
    resolveServiceId(provider, serviceHintsFromComponent(c), categoryHint) ??
    null;

  if (!serviceId) {
    return null;
  }

  const rawId = asString(c.id ?? c.componentId, `c${index + 1}`);
  const id = rawId.startsWith(`${variantId}-`) ? rawId : `${variantId}-${rawId}`;
  const logicalComponentId = asString(
    c.logicalComponentId ?? c.logicalId ?? c.logicalComponent ?? c.mapsTo,
    slugify(asString(c.logicalComponentName, `logical-${index + 1}`)),
  );

  return {
    id,
    logicalComponentId,
    serviceId,
    serviceName: asString(c.serviceName ?? c.service, serviceId),
    purpose: asString(c.purpose ?? c.role, "Mapped cloud service"),
    configuration:
      c.configuration && typeof c.configuration === "object"
        ? c.configuration
        : {},
    rationale: asString(c.rationale ?? c.reason, "Catalogue mapping"),
    limitations: arrayifyStrings(c.limitations ?? c.limits),
    ...(typeof c.alternativeConsidered === "string" && c.alternativeConsidered.trim()
      ? { alternativeConsidered: c.alternativeConsidered.trim() }
      : {}),
  };
}

function normalizeVariant(
  raw: unknown,
  index: number,
  forcedProvider: Provider,
): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const v = raw as Record<string, unknown>;
  const providerRaw = asString(v.provider ?? forcedProvider, forcedProvider).toLowerCase();
  const provider = providerSchema.safeParse(providerRaw).success
    ? (providerRaw as Provider)
    : forcedProvider;

  const name = asString(v.name ?? v.variantName, `Variant ${index + 1}`);
  const id = asString(v.id ?? v.variantId, slugify(`${provider}-${name}-${index + 1}`));

  const componentsRaw =
    v.components ?? v.services ?? v.mappings ?? v.architecture ?? v.resources;
  const components: Record<string, unknown>[] = [];
  if (Array.isArray(componentsRaw)) {
    for (let i = 0; i < componentsRaw.length; i += 1) {
      const item = normalizeVariantComponent(componentsRaw[i], i, id, provider);
      if (item) {
        components.push(item);
      }
    }
  }

  if (components.length === 0) {
    return null;
  }

  return {
    id,
    provider,
    name,
    strategy: mapStrategy(v.strategy ?? v.profile),
    summary: asString(v.summary ?? v.description, name),
    dataFlowNarrative: asString(
      v.dataFlowNarrative ?? v.dataFlow ?? v.flowNarrative,
      "",
    ) || undefined,
    components,
    assumptions: arrayifyStrings(v.assumptions),
    missingServicesOrPrices: arrayifyStrings(
      v.missingServicesOrPrices ?? v.gaps,
    ),
  };
}

export function preprocessProviderDesignResponse(
  input: unknown,
  forcedProvider: Provider,
): unknown {
  let variantsRaw: unknown;

  if (Array.isArray(input)) {
    variantsRaw = input;
  } else if (input && typeof input === "object") {
    const obj = input as Record<string, unknown>;

    if (Array.isArray(obj.variants)) {
      variantsRaw = obj.variants;
    } else if (Array.isArray(obj.architectureVariants)) {
      variantsRaw = obj.architectureVariants;
    } else if (Array.isArray(obj.options)) {
      variantsRaw = obj.options;
    } else if (obj.components || obj.services || obj.mappings) {
      variantsRaw = [input];
    } else {
      const wrapped = unwrapEnvelope(input, [
        "providerDesign",
        "design",
        "response",
        "result",
      ]) as Record<string, unknown>;
      if (Array.isArray(wrapped.variants)) {
        variantsRaw = wrapped.variants;
      } else if (wrapped.components || wrapped.services) {
        variantsRaw = [wrapped];
      } else {
        variantsRaw = [];
      }
    }
  } else {
    variantsRaw = [];
  }

  const variants: Record<string, unknown>[] = [];
  if (Array.isArray(variantsRaw)) {
    for (let i = 0; i < variantsRaw.length; i += 1) {
      const normalized = normalizeVariant(variantsRaw[i], i, forcedProvider);
      if (normalized) {
        variants.push(normalized);
      }
    }
  }

  return { variants };
}

export function createProviderDesignFromLlmSchema(provider: Provider) {
  return z.preprocess(
    (input) => preprocessProviderDesignResponse(input, provider),
    providerDesignResponseSchema,
  );
}

export const architectureVariantFromLlmSchema = z.preprocess(
  (input) => normalizeVariant(input, 0, "aws"),
  architectureVariantSchema,
);