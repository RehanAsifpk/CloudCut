import { describe, expect, it } from "vitest";

import { deriveCampusArtifacts } from "@/src/campus/campus-artifacts";
import type { CloudCutEvent } from "@/src/types";

let seq = 0;
function ev(type: CloudCutEvent["type"], data?: Record<string, unknown>): CloudCutEvent {
  seq += 1;
  return {
    eventId: `e${seq}`,
    sessionId: "s",
    sequence: seq,
    timestamp: new Date(0).toISOString(),
    type,
    agentId: "orchestrator",
    agentName: "Orchestrator",
    buildingId: "command_center",
    title: type,
    message: "",
    data,
  } as CloudCutEvent;
}

const variants = [
  { id: "aws-1", name: "AWS lean", provider: "aws", strategy: "cost-conscious", services: ["AWS Lambda", "Amazon SQS"] },
  { id: "az-1", name: "Azure lean", provider: "azure", strategy: "balanced", services: ["Azure Functions"] },
];

describe("deriveCampusArtifacts", () => {
  it("returns empty state for legacy events without data", () => {
    const out = deriveCampusArtifacts([ev("session_started"), ev("variants_generated", { variantIds: ["x"] })]);
    expect(out.variants).toEqual([]);
    expect(out.costs).toEqual({});
    expect(out.winner).toBeUndefined();
  });

  it("folds variants, costs, findings, revision and winner in order", () => {
    const out = deriveCampusArtifacts([
      ev("variants_generated", { variants }),
      ev("cost_estimates_completed", { costs: [{ variantId: "aws-1", usd: 40 }, { variantId: "az-1", usd: 55 }] }),
      ev("reviews_completed", { findings: [{ variantId: "aws-1", high: 2, medium: 1, low: 0 }] }),
      ev("agent_message", {
        revision: {
          round: 1,
          changes: ["Added Amazon S3", 7],
          costs: [{ variantId: "aws-1", usd: 46 }],
          findings: [{ variantId: "aws-1", high: 0, medium: 1, low: 0 }],
        },
      }),
      ev("final_report_ready", { recommendedVariantId: "aws-1" }),
    ]);
    expect(out.variants.map((v) => v.id)).toEqual(["aws-1", "az-1"]);
    expect(out.costs).toEqual({ "aws-1": 46, "az-1": 55 });
    expect(out.findings["aws-1"]?.high).toBe(0);
    expect(out.revision?.round).toBe(1);
    expect(out.revision?.changes).toEqual(["Added Amazon S3"]);
    expect(out.winner).toMatchObject({ variantId: "aws-1", name: "AWS lean", costUsd: 46 });
  });

  it("ignores malformed payloads", () => {
    const out = deriveCampusArtifacts([
      ev("variants_generated", { variants: [{ id: 3 }, null, "x"] }),
      ev("cost_estimates_completed", { costs: "nope" }),
    ]);
    expect(out.variants).toEqual([]);
    expect(out.costs).toEqual({});
  });
});
