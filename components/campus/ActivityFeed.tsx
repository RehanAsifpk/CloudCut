"use client";

import {
  eventTypeBadgeClass,
  eventTypeLabel,
  formatToolCallData,
} from "@/lib/event-display";
import type { CloudCutEvent } from "@/src/types";

type Props = {
  events: CloudCutEvent[];
  selectedAgentId?: string;
  onSelectAgent?: (agentId: string) => void;
};

export function ActivityFeed({
  events,
  selectedAgentId,
  onSelectAgent,
}: Props) {
  return (
    <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
      {events.length === 0 ? (
        <p className="text-sm text-slate-600">Events will appear as agents run.</p>
      ) : (
        events.map((event) => {
          const active = event.agentId === selectedAgentId;
          const toolDetail = formatToolCallData(event);
          const emphasize =
            event.type === "tool_call" || event.type === "agent_handoff";
          return (
            <button
              key={event.eventId}
              type="button"
              onClick={() => event.agentId && onSelectAgent?.(event.agentId)}
              className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition ${
                active
                  ? "border-teal-400 bg-teal-50"
                  : emphasize
                    ? "border-slate-200 bg-slate-50 hover:border-slate-300 hover:bg-white"
                    : "border-slate-200 bg-white hover:border-slate-300"
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-medium uppercase ${eventTypeBadgeClass(event.type, "light")}`}
                >
                  {eventTypeLabel(event.type)}
                </span>
                <span className="font-medium text-slate-900">{event.title}</span>
                <span className="ml-auto text-slate-500">#{event.sequence}</span>
              </div>
              <p className="mt-1 text-slate-700">{event.message}</p>
              {toolDetail ? (
                <p className="mt-1 font-mono text-[10px] text-emerald-800">
                  {toolDetail}
                </p>
              ) : null}
              {event.agentName ? (
                <p className="mt-1 text-slate-600">{event.agentName}</p>
              ) : null}
            </button>
          );
        })
      )}
    </div>
  );
}