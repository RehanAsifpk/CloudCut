"use client";

import { useMemo } from "react";

import { listItemKey } from "@/lib/react-list-keys";
import {
  eventTypeBadgeClass,
  eventTypeLabel,
  formatToolCallData,
} from "@/lib/event-display";
import { AGENT_NAMES, type AgentId } from "@/src/orchestration/agents-metadata";
import type { CloudCutEvent } from "@/src/types";

const HANDOFF_TYPES = new Set<CloudCutEvent["type"]>([
  "agent_handoff",
  "agent_message",
  "tool_call",
  "agent_finding",
]);

function targetAgent(event: CloudCutEvent): string | undefined {
  const data = event.data;
  if (!data || typeof data !== "object") {
    return undefined;
  }
  const to = data.toAgentId ?? data.targetAgentId;
  return typeof to === "string" ? to : undefined;
}

type Props = {
  events: CloudCutEvent[];
  maxItems?: number;
  onSelectAgent?: (agentId: string) => void;
  className?: string;
  /** Dark cards for overlays on the 3D canvas; default is light workspace chrome. */
  surface?: "light" | "dark";
};

export function AgentHandoffStream({
  events,
  maxItems = 80,
  onSelectAgent,
  className = "",
  surface = "light",
}: Props) {
  const stream = useMemo(
    () => events.filter((e) => HANDOFF_TYPES.has(e.type)).slice(-maxItems),
    [events, maxItems],
  );
  const light = surface === "light";
  const card = light
    ? "border-slate-200 bg-slate-50 hover:border-teal-300 hover:bg-white"
    : "border-slate-700 bg-slate-900/50 hover:border-slate-600 hover:bg-slate-900/70";
  const fromCls = light ? "font-medium text-slate-900" : "font-medium text-slate-200";
  const toCls = light ? "text-slate-800" : "text-slate-300";
  const arrowCls = light ? "text-teal-700" : "text-sky-400";
  const metaCls = light ? "text-slate-600" : "text-slate-400";
  const titleCls = light ? "text-slate-800" : "text-slate-300";
  const bodyCls = light ? "text-slate-700" : "text-slate-400";
  const toolCls = light ? "text-emerald-800" : "text-emerald-300/90";

  if (stream.length === 0) {
    return (
      <p className={`text-xs ${light ? "text-slate-600" : "text-slate-500"}`}>
        Agent handoffs and messages appear here as the board runs.
      </p>
    );
  }

  return (
    <ol
      className={`min-h-0 flex-1 space-y-2 overflow-y-auto pr-1 text-xs ${className}`}
    >
      {stream.map((event, index) => {
        const from = event.agentName ?? event.agentId ?? "Agent";
        const toId = targetAgent(event);
        const toName =
          toId && toId in AGENT_NAMES
            ? AGENT_NAMES[toId as AgentId]
            : toId;
        const toolDetail = formatToolCallData(event);

        return (
          <li key={event.eventId ?? listItemKey("handoff", index)}>
            <button
              type="button"
              onClick={() => event.agentId && onSelectAgent?.(event.agentId)}
              className={`w-full rounded-lg border px-2.5 py-2 text-left ${card}`}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`rounded px-1 py-0.5 text-[9px] uppercase ${eventTypeBadgeClass(event.type, surface)}`}
                >
                  {eventTypeLabel(event.type)}
                </span>
                <span className={fromCls}>{from}</span>
                {toName ? (
                  <>
                    <span className={arrowCls} aria-hidden>
                      →
                    </span>
                    <span className={toCls}>{toName}</span>
                  </>
                ) : null}
                <span className={`ml-auto ${metaCls}`}>#{event.sequence}</span>
              </div>
              <p className={`mt-1 ${bodyCls}`}>
                <span className={titleCls}>{event.title}</span>
                {" — "}
                {event.message}
              </p>
              {toolDetail ? (
                <p className={`mt-0.5 font-mono text-[10px] ${toolCls}`}>
                  {toolDetail}
                </p>
              ) : null}
            </button>
          </li>
        );
      })}
    </ol>
  );
}