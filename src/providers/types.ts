import type { Provider } from "@/src/types";

export type ServiceCostModel =
  | "pay-per-use"
  | "always-on"
  | "always-on-or-scaled"
  | "fixed-monthly"
  | "fixed-plus-usage";

export type CloudServiceCatalogueEntry = {
  id: string;
  provider: Provider;
  displayName: string;
  category: string;
  description: string;
  /** Capability tags (see src/providers/service-capabilities.ts) used for coverage, revision and diagrams. */
  capabilities: string[];
  typicalUseCases: string[];
  bestFor: string;
  avoidWhen: string;
  costModel: ServiceCostModel;
  opsEffort: "low" | "medium" | "high";
  limits: string[];
  /** Closest service id on the other provider. */
  equivalent?: string;
};
