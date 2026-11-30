"use client";

import { useState, type ReactNode } from "react";

import { AgentHandoffStream } from "@/components/campus/AgentHandoffStream";
import { CampusShell } from "@/components/campus/CampusShell";
import { WorkflowProgress } from "@/components/campus/WorkflowProgress";
import { ProjectIntakeChat } from "@/components/setup/ProjectIntakeChat";
import type { ReviewIntake } from "@/lib/review-intake";
import type { CampusBuildingId } from "@/src/campus/buildings";
import type { CloudCutEvent } from "@/src/types";

type UiPhase = "setup" | "running" | "clarification" | "results" | "error";

type Props = {
  events: CloudCutEvent[];
  phase: UiPhase;
  error?: string;
  briefRejected?: boolean;
  warning?: string;
  clarificationQuestions: string[];
  clarificationAnswers: Record<string, string>;
  onClarificationAnswers: (answers: Record<string, string>) => void;
  selectedAgentId?: string;
  selectedBuildingId?: CampusBuildingId;
  onSelectAgent: (id: string) => void;
  onSelectBuilding: (id: CampusBuildingId) => void;
  onSubmitIntake: (values: ReviewIntake) => void;
  onClarificationSubmit: () => void;
  onClarificationSkip: () => void;
  pricingToolCallCount?: number;
  onOpenReport?: () => void;
  initialBrief?: string;
};

export function Campus3DWorkspace({
  events,
  phase,
  error,
  briefRejected,
  warning,
  clarificationQuestions,
  clarificationAnswers,
  onClarificationAnswers,
  selectedAgentId,
  selectedBuildingId,
  onSelectAgent,
  onSelectBuilding,
  onSubmitIntake,
  onClarificationSubmit,
  onClarificationSkip,
  onOpenReport,
  initialBrief,
}: Props) {
  const [handoffsOpen, setHandoffsOpen] = useState(true);
  if (phase === "setup" && !handoffsOpen) {
    setHandoffsOpen(true);
  }

  const showHandoffs = handoffsOpen && events.length > 0 && phase !== "setup";
  const showWorkflow = phase === "running" || phase === "clarification";

  if (phase === "setup") {
    return (
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-100 lg:flex-row">
        <aside className="order-1 flex max-h-[min(52vh,28rem)] w-full shrink-0 flex-col overflow-y-auto border-b border-slate-200 bg-white shadow-sm lg:order-2 lg:max-h-none lg:w-[min(100%,26rem)] lg:border-b-0 lg:border-l xl:w-[30rem]">
          <div className="p-4 sm:p-5">
            <h1 className="text-lg font-semibold text-slate-900">
              Start your review
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Brief the Requirements Analyst — the agent campus wakes up as the
              board runs.
            </p>
            <div className="mt-4">
              <ProjectIntakeChat
                variant="dashboard"
                onSubmit={onSubmitIntake}
                initialDescription={initialBrief}
              />
            </div>
          </div>
        </aside>
        <div className="relative order-2 min-h-[42vh] min-w-0 flex-1 lg:order-1 lg:min-h-0">
          <CampusShell
            layout="fullscreen"
            events={events}
            selectedAgentId={selectedAgentId}
            selectedBuildingId={selectedBuildingId}
            onSelectAgent={onSelectAgent}
            onSelectBuilding={onSelectBuilding}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden bg-[#0a1628]">
      {showHandoffs ? (
        <aside className="flex w-[min(100%,20rem)] shrink-0 flex-col border-r border-slate-700/50 bg-white shadow-lg sm:w-72 lg:w-80">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5">
            <span className="text-xs font-semibold uppercase tracking-wide text-teal-800">
              {phase === "results" ? "Session log" : "Handoffs"}
            </span>
            <button
              type="button"
              className="rounded px-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              onClick={() => setHandoffsOpen(false)}
              aria-label="Hide handoffs"
            >
              ✕
            </button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden p-2">
            <AgentHandoffStream
              events={events}
              onSelectAgent={onSelectAgent}
              maxItems={100}
            />
          </div>
        </aside>
      ) : null}

      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="relative min-h-0 flex-1">
          <CampusShell
            layout="fullscreen"
            events={events}
            selectedAgentId={selectedAgentId}
            selectedBuildingId={selectedBuildingId}
            onSelectAgent={onSelectAgent}
            onSelectBuilding={onSelectBuilding}
            onOpenReport={onOpenReport}
          />
        </div>

        {events.length > 0 && !showHandoffs ? (
          <button
            type="button"
            onClick={() => setHandoffsOpen(true)}
            className="absolute left-3 top-3 z-20 rounded-lg border border-white/30 bg-slate-950/90 px-3 py-1.5 text-xs font-medium text-white shadow-md backdrop-blur-sm"
          >
            {phase === "results" ? "Show session log" : "Show handoffs"}
          </button>
        ) : null}

        {showWorkflow && !showHandoffs ? (
          <div className="pointer-events-none absolute bottom-16 left-3 z-10 hidden w-44 sm:block">
            <div className="pointer-events-auto rounded-xl border border-slate-200 bg-white/95 p-3 shadow-md">
              <p className="text-[10px] font-medium uppercase text-slate-500">
                Workflow
              </p>
              <WorkflowProgress events={events} running={phase === "running"} />
            </div>
          </div>
        ) : null}

        {phase === "running" ? (
          <p className="pointer-events-none absolute inset-x-0 bottom-16 z-10 hidden text-center text-xs font-medium text-white drop-shadow-md sm:block">
            Handoffs on the left · click buildings on the campus
          </p>
        ) : null}

        {phase === "clarification" ? (
          <Overlay className="inset-x-0 bottom-16 z-30 flex justify-center px-4 sm:px-6">
            <div className="pointer-events-auto w-full max-w-lg space-y-3 rounded-2xl border border-amber-200 bg-white p-4 shadow-xl sm:p-5">
              <p className="text-sm font-medium text-amber-900">
                A few quick clarifications
              </p>
              {clarificationQuestions.map((question, qIndex) => (
                <div key={`clarification-q-${qIndex}`}>
                  <label className="mb-1 block text-xs font-medium text-slate-800">
                    {question}
                  </label>
                  <input
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                    value={clarificationAnswers[question] ?? ""}
                    onChange={(e) =>
                      onClarificationAnswers({
                        ...clarificationAnswers,
                        [question]: e.target.value,
                      })
                    }
                  />
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="flex-1 rounded-lg bg-teal-700 px-3 py-2 text-sm text-white hover:bg-teal-800"
                  onClick={onClarificationSubmit}
                >
                  Send answers
                </button>
                <button
                  type="button"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700"
                  onClick={onClarificationSkip}
                >
                  Skip
                </button>
              </div>
            </div>
          </Overlay>
        ) : null}

        {phase === "error" ? (
          <Overlay className="inset-x-0 bottom-24 z-30 flex justify-center px-4">
            <div
              className={`pointer-events-auto max-w-md rounded-xl border p-4 text-sm ${
                briefRejected
                  ? "border-amber-300 bg-amber-50 text-amber-950"
                  : "border-rose-300 bg-rose-50 text-rose-900"
              }`}
            >
              <p className="font-semibold">
                {briefRejected ? "Brief not supported" : "Review failed"}
              </p>
              <p className="mt-1">{error}</p>
            </div>
          </Overlay>
        ) : null}

        {phase === "results" && warning ? (
          <p className="pointer-events-auto absolute right-3 top-3 z-20 max-w-xs rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-900 shadow-sm">
            {warning}
          </p>
        ) : null}
      </div>
    </div>
  );
}

function Overlay({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`pointer-events-none absolute ${className ?? ""}`}>
      {children}
    </div>
  );
}