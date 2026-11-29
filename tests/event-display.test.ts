import { describe, expect, it } from "vitest";

import { formatToolCallData, speechLineFromEvent } from "@/lib/event-display";
import type { CloudCutEvent } from "@/src/types";

const base: Omit<CloudCutEvent, "type" | "title" | "message"> = {
  eventId: "e1",
  sessionId: "s1",
  sequence: 1,
  timestamp: new Date().toISOString(),
  agentId: "cost_estimator",
  agentName: "Cost Intelligence Analyst",
};

describe("event-display", () => {
  it("formats tool call args", () => {
    const event: CloudCutEvent = {
      ...base,
      type: "tool_call",
      title: "Tool: price_variant",
      message: "Priced aws-balanced-1 at $120/mo",
      data: {
        toolName: "price_variant",
        arguments: { variantId: "aws-balanced-1" },
      },
    };
    expect(formatToolCallData(event)).toContain("price_variant");
    expect(speechLineFromEvent(event)).toContain("price_variant");
  });
});