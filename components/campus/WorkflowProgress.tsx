"use client";

import type { CloudCutEvent } from "@/src/types";

const STAGES = [
  {
    key: "requirements",
    label: "Requirements",
    doneTypes: ["requirements_completed"] as const,
  },
  {
    key: "logical",
    label: "Logical design",
    doneTypes: ["agent_message"] as const,
    activeWhen: (events: CloudCutEvent[], running: boolean) =>
      running &&
      events.some((e) => e.agentId === "solution_architect") &&
      !events.some((e) => e.type === "variants_generated"),
  },
  {
    key: "variants",
    label: "Variants",
    doneTypes: ["variants_generated"] as const,
  },
  {
    key: "cost",
    label: "Costing",
    doneTypes: ["cost_estimates_completed"] as const,
    activeWhen: (events: CloudCutEvent[], running: boolean) =>
      running &&
      (events.some(
        (e) => e.type === "tool_call" && e.agentId === "cost_estimator",
      ) ||
        events.some(
          (e) =>
            e.agentId === "cost_estimator" && e.type === "agent_started",
        )) &&
      !events.some((e) => e.type === "cost_estimates_completed"),
  },
  {
    key: "reviews",
    label: "Reviews",
    doneTypes: ["reviews_completed"] as const,
  },
  {
    key: "critic",
    label: "Critic",
    doneTypes: ["critic_feedback"] as const,
  },
  {
    key: "redesign",
    label: "Designer rework",
    doneTypes: [] as const,
    doneWhen: (events: CloudCutEvent[]) =>
      events.some(
        (e) =>
          e.type === "agent_message" &&
          e.title === "Revised variant",
      ),
    activeWhen: (events: CloudCutEvent[], running: boolean) =>
      running &&
      events.some(
        (e) =>
          e.type === "agent_handoff" &&
          e.title === "Send back to designer",
      ) &&
      !events.some(
        (e) =>
          e.type === "agent_message" &&
          e.title === "Revised variant",
      ),
  },
  {
    key: "report",
    label: "Report",
    doneTypes: ["final_report_ready", "session_completed"] as const,
  },
] as const;

type Props = {
  events: CloudCutEvent[];
  running: boolean;
};

export function WorkflowProgress({ events, running }: Props) {
  const typeSet = new Set(events.map((e) => e.type));
  const toolCalls = events.filter((e) => e.type === "tool_call").length;

  return (
    <ol className="space-y-2">
      {STAGES.map((stage) => {
        const done =
          stage.doneTypes.some((t) => typeSet.has(t)) ||
          ("doneWhen" in stage && stage.doneWhen(events));
        const active =
          !done &&
          "activeWhen" in stage &&
          stage.activeWhen(events, running);
        return (
          <li key={stage.key} className="flex items-center gap-2 text-sm">
            <span
              className={`inline-block h-2.5 w-2.5 rounded-full ${
                done
                  ? "bg-emerald-400"
                  : active
                    ? "bg-sky-400 animate-pulse"
                    : running
                      ? "bg-amber-400"
                      : "bg-slate-600"
              }`}
            />
            <span
              className={
                done
                  ? "font-medium text-slate-900"
                  : active
                    ? "text-slate-800"
                    : "text-slate-600"
              }
            >
              {stage.label}
              {stage.key === "cost" && toolCalls > 0 ? (
                <span className="ml-1 text-xs text-emerald-500">
                  ({toolCalls} tools)
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}