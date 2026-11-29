import { describe, expect, it } from "vitest";

import {
  logicalArchitectureFromLlmSchema,
  preprocessLogicalArchitecture,
} from "@/src/schemas/coerce-logical-architecture";

describe("preprocessLogicalArchitecture", () => {
  it("maps alternate component keys and flow aliases", () => {
    const coerced = preprocessLogicalArchitecture({
      architecture: {
        overview: "Distributed platform",
        logicalComponents: [
          {
            componentName: "Client UI",
            type: "frontend",
            dependencies: [],
            purpose: "Operator interface",
          },
          {
            componentName: "Core API",
            type: "api",
            dependencies: ["Client UI"],
            purpose: "Business APIs",
          },
        ],
        dataFlows: [
          { source: "Client UI", target: "Core API", label: "REST calls" },
        ],
        openQuestions: ["RPO target?"],
      },
    });

    const parsed = logicalArchitectureFromLlmSchema.safeParse(coerced);
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      return;
    }
    expect(parsed.data.components[0]?.id).toBeTruthy();
    expect(parsed.data.components[0]?.category).toBe("frontend");
    expect(parsed.data.flows[0]?.description).toBe("REST calls");
  });
});