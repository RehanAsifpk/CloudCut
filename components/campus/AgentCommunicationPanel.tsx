"use client";

import { useMemo } from "react";

import {
  eventTypeBadgeClass,
  eventTypeLabel,
  formatToolCallData,
  isCommunicationEvent,
  speechLineFromEvent,
} from "@/lib/event-display";
import type { CloudCutEvent } from "@/src/types";

type Props = {
  events: CloudCutEvent[];
  selectedAgentId?: string;
  onSelectAgent?: (agentId: string) => void;
  maxItems?: number;
  compact?: boolean;
  surface?: "light" | "dark";
};

export function AgentCommunicationPanel({
  events,
  selectedAgentId,
  onSelectAgent,
  maxItems = 12,
  compact = false,
  surface = "light",
}: Props) {
  const thread = useMemo(
    () =>
      events
        .filter(isCommunicationEvent)
        .slice(-maxItems)
        .reverse(),
    [events, maxItems],
  );

  const toolSteps = useMemo(
    () => events.filter((e) => e.type === "tool_call").length,
    [events],
  );

  const light = surface === "light";

  if (thread.length === 0) {
    return (
      <p className={`text-sm ${light ? "text-slate-600" : "text-slate-500"}`}>
        Live agent handoffs and tool calls will appear here during a review.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {toolSteps > 0 ? (
        <p
          className={`text-[11px] ${light ? "text-emerald-800" : "text-emerald-400"}`}
        >
          {toolSteps} pricing tool call{toolSteps === 1 ? "" : "s"} this session
        </p>
      ) : null}
      <ul
        className={`space-y-2 overflow-y-auto pr-1 ${
          compact ? "max-h-36" : "max-h-64"
        }`}
      >
        {thread.map((event) => {
          const active = event.agentId === selectedAgentId;
          const toolDetail = formatToolCallData(event);
          return (
            <li key={event.eventId}>
              <button
                type="button"
                onClick={() => event.agentId && onSelectAgent?.(event.agentId)}
                className={`w-full rounded-lg border px-3 py-2 text-left transition ${
                  active
                    ? light
                      ? "border-teal-400 bg-teal-50"
                      : "border-sky-500 bg-sky-950/30"
                    : light
                      ? "border-slate-200 bg-white hover:border-slate-300"
                      : "border-slate-800 bg-slate-950/40 hover:border-slate-700"
                }`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ${eventTypeBadgeClass(event.type, surface)}`}
                  >
                    {eventTypeLabel(event.type)}
                  </span>
                  <span
                    className={`text-[11px] font-medium ${light ? "text-slate-900" : "text-slate-200"}`}
                  >
                    {event.agentName ?? event.agentId ?? "Agent"}
                  </span>
                  <span className="ml-auto text-[10px] text-slate-500">
                    #{event.sequence}
                  </span>
                </div>
                <p
                  className={`mt-1 ${
                    compact ? "text-[11px] line-clamp-2" : "text-xs"
                  } ${light ? "text-slate-700" : "text-slate-300"}`}
                  title={speechLineFromEvent(event)}
                >
                  <span className={light ? "text-slate-800" : "text-slate-400"}>
                    {event.title}
                  </span>
                  {" — "}
                  {event.message}
                </p>
                {toolDetail ? (
                  <p
                    className={`mt-1 font-mono text-[10px] ${
                      light ? "text-emerald-800" : "text-emerald-300/90"
                    }`}
                  >
                    {toolDetail}
                  </p>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}