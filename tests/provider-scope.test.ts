import { describe, expect, it } from "vitest";

import { validateVariantServices } from "@/src/providers/validate-variant";
import type { ArchitectureVariant } from "@/src/types";

describe("provider adapters", () => {
  it("flags unknown AWS service ids", () => {
    const variant: ArchitectureVariant = {
      id: "v1",
      provider: "aws",
      name: "Test",
      strategy: "balanced",
      summary: "s",
      components: [
        {
          id: "x",
          logicalComponentId: "api",
          serviceId: "aws-made-up",
          serviceName: "Fake",
          purpose: "p",
          configuration: {},
          rationale: "r",
          limitations: [],
        },
      ],
      assumptions: [],
      missingServicesOrPrices: [],
    };
    const validated = validateVariantServices(variant);
    expect(validated.missingServicesOrPrices.length).toBeGreaterThan(0);
  });

  it("accepts catalogue-backed azure service ids", () => {
    const variant: ArchitectureVariant = {
      id: "v2",
      provider: "azure",
      name: "Test",
      strategy: "balanced",
      summary: "s",
      components: [
        {
          id: "x",
          logicalComponentId: "api",
          serviceId: "azure-app-service",
          serviceName: "Azure App Service",
          purpose: "p",
          configuration: {},
          rationale: "r",
          limitations: [],
        },
      ],
      assumptions: [],
      missingServicesOrPrices: [],
    };
    const validated = validateVariantServices(variant);
    expect(validated.missingServicesOrPrices).toHaveLength(0);
  });
});