import type {
  ArchitectureVariant,
  LogicalArchitecture,
  Provider,
  RequirementsModel,
} from "@/src/types";

import { buildDataPipelineVariants, isBatchDataWorkload } from "./data-pipeline-templates";
import { getCatalogueForProvider } from "./load-catalogue";
import {
  capabilityNeedsFromText,
  resolveByCapabilities,
  resolveServiceId,
} from "./resolve-service-id";

type Strategy = ArchitectureVariant["strategy"];

function serviceName(provider: Provider, serviceId: string): string {
  return (
    getCatalogueForProvider(provider).find((s) => s.id === serviceId)
      ?.displayName ?? serviceId
  );
}

export function buildFallbackVariants(
  provider: Provider,
  logical: LogicalArchitecture,
  requirements: RequirementsModel,
): ArchitectureVariant[] {
  if (isBatchDataWorkload(requirements)) {
    return buildDataPipelineVariants(provider, logical, requirements);
  }
  const strategies: Strategy[] = ["cost-conscious", "scalability-focused"];

  return strategies.map((strategy, index) => {
    const id = `${provider}-${strategy}-${index + 1}`;
    const components = logical.components.map((component, cIndex) => {
      const needs =
        component.capabilityNeeds?.length
          ? component.capabilityNeeds
          : capabilityNeedsFromText(
              `${component.name} ${component.responsibility}`,
              component.category,
            );
      const serviceId =
        resolveServiceId(provider, [component.name]) ??
        resolveByCapabilities(provider, needs, strategy) ??
        resolveServiceId(provider, [], component.category) ??
        (provider === "aws" ? "aws-lambda" : "azure-functions");

      return {
        id: `${id}-c${cIndex + 1}`,
        logicalComponentId: component.id,
        serviceId,
        serviceName: serviceName(provider, serviceId),
        purpose: component.responsibility,
        configuration: {},
        rationale: `Fallback ${strategy} mapping for ${component.name}: needs ${needs.join(", ") || component.category}`,
        limitations: ["Generated after designer validation failure"],
      };
    });

    return {
      id,
      provider,
      name: `${provider.toUpperCase()} ${strategy} fallback`,
      strategy,
      summary: `Deterministic ${strategy} capability mapping for ${requirements.projectType}`,
      components,
      assumptions: [
        "Designer LLM output failed validation; fallback mapping applied.",
        ...requirements.assumptions.slice(0, 3),
      ],
      missingServicesOrPrices: [],
    } satisfies ArchitectureVariant;
  });
}
