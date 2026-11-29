import {
  hasAlwaysOnCompute,
  hasDurableBuffer,
  variantHasCapability,
  workerComponents,
} from "@/src/providers/service-capabilities";
import type { ArchitectureVariant } from "@/src/types";

export type StrategyArchetype =
  | "minimal-cost"
  | "queue-resilient"
  | "throughput-growth"
  | "balanced";

export function inferStrategyArchetype(
  variant: ArchitectureVariant,
): StrategyArchetype {
  const buffered = hasDurableBuffer(variant);
  const alwaysOn = hasAlwaysOnCompute(variant);
  const scaleToZeroOnly =
    variantHasCapability(variant, ["scale-to-zero"]) && !alwaysOn;

  if (buffered && workerComponents(variant).length > 0 && variant.strategy !== "scalability-focused") {
    return "queue-resilient";
  }
  if (variant.strategy === "scalability-focused" || (alwaysOn && buffered)) {
    return "throughput-growth";
  }
  if (variant.strategy === "cost-conscious" || scaleToZeroOnly) {
    return "minimal-cost";
  }
  return "balanced";
}

export const ARCHETYPE_LABELS: Record<StrategyArchetype, string> = {
  "minimal-cost": "Minimal operational cost",
  "queue-resilient": "Queue-driven / resilient pipeline",
  "throughput-growth": "Higher-throughput processing",
  balanced: "Balanced managed services",
};
