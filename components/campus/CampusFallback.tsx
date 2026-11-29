"use client";

import { useMemo } from "react";

import { CAMPUS_BUILDINGS, type CampusBuildingId } from "@/src/campus/buildings";
import { BUILDING_VISUALS } from "@/src/campus/building-styles";
import { deriveAvatarStates } from "@/src/campus/derive-avatar-states";
import { AGENT_NAMES } from "@/src/orchestration/agents-metadata";
import type { CloudCutEvent } from "@/src/types";

type Props = {
  events: CloudCutEvent[];
  selectedAgentId?: string;
  onSelectAgent?: (agentId: string) => void;
  layout?: "hero" | "compact" | "fullscreen";
};

export function CampusFallback({
  events,
  selectedAgentId,
  onSelectAgent,
  layout = "hero",
}: Props) {
  const avatars = useMemo(() => deriveAvatarStates(events), [events]);
  const isDashboard = layout === "compact";

  if (isDashboard) {
    return (
      <div className="max-h-72 min-h-[11rem] overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3">
        <p className="mb-2 text-[11px] font-medium text-slate-600">
          Agent map (2D) · click an agent to inspect
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {(Object.keys(CAMPUS_BUILDINGS) as CampusBuildingId[]).map((buildingId) => {
            const agents = Object.values(avatars).filter(
              (a) => a.buildingId === buildingId,
            );
            if (agents.length === 0) {
              return null;
            }
            return (
              <div
                key={buildingId}
                className="rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm"
              >
                <p
                  className="text-xs font-semibold text-slate-900"
                  style={{ color: BUILDING_VISUALS[buildingId].accent }}
                >
                  {CAMPUS_BUILDINGS[buildingId].label}
                </p>
                <ul className="mt-1.5 space-y-0.5">
                  {agents.map((agent) => (
                    <li key={agent.agentId}>
                      <button
                        type="button"
                        onClick={() => onSelectAgent?.(agent.agentId)}
                        className={`w-full rounded-md px-2 py-1 text-left text-xs transition ${
                          selectedAgentId === agent.agentId
                            ? "bg-teal-50 font-medium text-teal-900 ring-1 ring-teal-200"
                            : "text-slate-800 hover:bg-slate-100"
                        }`}
                      >
                        {AGENT_NAMES[agent.agentId]}{" "}
                        <span className="text-slate-500">· {agent.status}</span>
                        {agent.message ? (
                          <span className="mt-0.5 block text-[10px] font-normal text-slate-600 line-clamp-2">
                            {agent.message}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const heightClass =
    layout === "fullscreen"
      ? "h-full min-h-[420px]"
      : "h-[clamp(28rem,68vh,52rem)] min-h-[420px]";

  return (
    <div className={`${heightClass} w-full overflow-y-auto bg-[#0a2463] p-4`}>
      <p className="mb-3 text-xs text-slate-300">
        WebGL unavailable — 2D campus fallback (same agent IDs and statuses).
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        {(Object.keys(CAMPUS_BUILDINGS) as CampusBuildingId[]).map((buildingId) => {
          const agents = Object.values(avatars).filter(
            (a) => a.buildingId === buildingId,
          );
          return (
            <div
              key={buildingId}
              className="rounded-lg border border-slate-700 bg-slate-900/80 p-3"
              style={{
                boxShadow: `inset 0 0 0 1px ${BUILDING_VISUALS[buildingId].accent}44`,
              }}
            >
              <p
                className="text-sm font-medium"
                style={{ color: BUILDING_VISUALS[buildingId].accent }}
              >
                {CAMPUS_BUILDINGS[buildingId].label}
              </p>
              <ul className="mt-2 space-y-1">
                {agents.map((agent) => (
                  <li key={agent.agentId}>
                    <button
                      type="button"
                      onClick={() => onSelectAgent?.(agent.agentId)}
                      className={`w-full rounded px-2 py-1 text-left text-xs ${
                        selectedAgentId === agent.agentId
                          ? "bg-sky-800/60 text-sky-100"
                          : "text-slate-200 hover:bg-slate-800"
                      }`}
                    >
                      {AGENT_NAMES[agent.agentId]} · {agent.status}
                      {agent.message ? (
                        <span className="mt-0.5 block text-[10px] text-slate-300 line-clamp-2">
                          {agent.message}
                        </span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}