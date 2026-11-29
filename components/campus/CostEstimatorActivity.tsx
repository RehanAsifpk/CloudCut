"use client";

import { useMemo } from "react";

import { formatToolCallData } from "@/lib/event-display";
import type { CloudCutEvent } from "@/src/types";

type Props = {
  events: CloudCutEvent[];
};

export function CostEstimatorActivity({ events }: Props) {
  const toolEvents = useMemo(
    () =>
      events.filter(
        (e) => e.type === "tool_call" && e.agentId === "cost_estimator",
      ),
    [events],
  );
  const costingDone = useMemo(
    () => events.some((e) => e.type === "cost_estimates_completed"),
    [events],
  );

  if (toolEvents.length === 0 && !costingDone) {
    return (
      <p className="text-xs text-slate-600">
        Cost agent uses catalogue tools — steps appear here when pricing runs.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-700">
        {costingDone
          ? `Completed after ${toolEvents.length} tool step(s).`
          : `Running — ${toolEvents.length} tool step(s) so far.`}
      </p>
      <ol className="max-h-40 space-y-1 overflow-y-auto text-xs">
        {toolEvents.map((event) => (
          <li
            key={event.eventId}
            className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1"
          >
            <span className="font-medium text-emerald-900">{event.title}</span>
            <p className="text-slate-700">{event.message}</p>
            {formatToolCallData(event) ? (
              <p className="font-mono text-[10px] text-emerald-800">
                {formatToolCallData(event)}
              </p>
            ) : null}
          </li>
        ))}
      </ol>
    </div>
  );
}