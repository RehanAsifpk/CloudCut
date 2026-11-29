"use client";

import { useMemo } from "react";

import {
  eventTypeBadgeClass,
  eventTypeLabel,
  formatToolCallData,
} from "@/lib/event-display";
import { AGENT_NAMES, type AgentId } from "@/src/orchestration/agents-metadata";
import type {
  CloudCutEvent,
  FinalArchitectureReport,
  ReviewFinding,
} from "@/src/types";

type Props = {
  selectedAgentId?: string;
  events: CloudCutEvent[];
  report?: FinalArchitectureReport;
};

function isAgentId(id: string): id is AgentId {
  return id in AGENT_NAMES;
}

export function AgentDetailsPanel({
  selectedAgentId,
  events,
  report,
}: Props) {
  const agentEvents = useMemo(
    () =>
      selectedAgentId
        ? events.filter((e) => e.agentId === selectedAgentId)
        : [],
    [events, selectedAgentId],
  );

  const findings = useMemo(() => {
    if (!report || !selectedAgentId) {
      return [] as ReviewFinding[];
    }
    const reviewerMap: Record<string, ReviewFinding["reviewer"] | undefined> = {
      performance_reviewer: "performance",
      security_reviewer: "security_reliability",
      optimization_critic: "critic",
    };
    const reviewer = reviewerMap[selectedAgentId];
    const all = report.variants.flatMap((v) => v.findings);
    if (reviewer) {
      return all.filter((f) => f.reviewer === reviewer);
    }
    return all.slice(0, 6);
  }, [report, selectedAgentId]);

  if (!selectedAgentId || !isAgentId(selectedAgentId)) {
    return (
      <p className="text-sm text-slate-600">
        Select an agent in the campus or activity feed to see details.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
        <h3 className="text-sm font-semibold text-slate-900">
          {AGENT_NAMES[selectedAgentId]}
        </h3>
        <p className="mt-1 text-xs text-slate-600">{selectedAgentId}</p>
      </div>
      <div>
        <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
          Session events
        </h4>
        <ul className="max-h-40 space-y-2 overflow-y-auto text-xs text-slate-800">
          {agentEvents.length === 0 ? (
            <li className="text-slate-600">No events for this agent yet.</li>
          ) : (
            agentEvents.map((event) => (
              <li
                key={event.eventId}
                className="rounded border border-slate-200 bg-white px-2 py-1.5"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-slate-500">#{event.sequence}</span>
                  <span
                    className={`rounded px-1 py-0.5 text-[9px] uppercase ${eventTypeBadgeClass(event.type, "light")}`}
                  >
                    {eventTypeLabel(event.type)}
                  </span>
                </div>
                <p className="mt-0.5 font-medium text-slate-900">{event.title}</p>
                <p className="text-slate-700">{event.message}</p>
                {formatToolCallData(event) ? (
                  <p className="mt-0.5 font-mono text-[10px] text-emerald-800">
                    {formatToolCallData(event)}
                  </p>
                ) : null}
              </li>
            ))
          )}
        </ul>
      </div>
      {findings.length > 0 ? (
        <div>
          <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
            Related findings
          </h4>
          <ul className="space-y-2 text-xs text-slate-800">
            {findings.slice(0, 5).map((f, i) => (
              <li
                key={`${f.title}-${i}`}
                className="rounded border border-slate-200 bg-white px-2 py-1"
              >
                <span className="font-medium text-slate-900">{f.title}</span>
                <p className="text-slate-700">{f.description}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}