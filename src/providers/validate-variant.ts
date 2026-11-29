import { getServiceById } from "./load-catalogue";

import type { ArchitectureVariant } from "@/src/types";

export function validateVariantServices(variant: ArchitectureVariant): ArchitectureVariant {
  const missing: string[] = [...variant.missingServicesOrPrices];

  for (const component of variant.components) {
    const known = getServiceById(variant.provider, component.serviceId);
    if (!known) {
      const label = `${component.serviceId} (${component.serviceName})`;
      if (!missing.includes(label)) {
        missing.push(label);
      }
    } else if (component.serviceName !== known.displayName) {
      component.serviceName = known.displayName;
    }
  }

  return { ...variant, missingServicesOrPrices: missing };
}