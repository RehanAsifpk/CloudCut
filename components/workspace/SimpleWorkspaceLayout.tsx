"use client";

import { useMemo } from "react";

import { AgentDetailsPanel } from "@/components/campus/AgentDetailsPanel";
import { ActivityFeed } from "@/components/campus/ActivityFeed";
import { AgentHandoffStream } from "@/components/campus/AgentHandoffStream";
import { CostEstimatorActivity } from "@/components/campus/CostEstimatorActivity";
import { CampusShell } from "@/components/campus/CampusShell";
import { WorkflowProgress } from "@/components/campus/WorkflowProgress";
import { ProjectIntakeChat } from "@/components/setup/ProjectIntakeChat";
import type { ReviewIntake } from "@/lib/review-intake";
import type { CampusBuildingId } from "@/src/campus/buildings";
import type { CloudCutEvent, FinalArchitectureReport } from "@/src/types";

type UiPhase = "setup" | "running" | "clarification" | "results" | "error";

type Props = {
  events: CloudCutEvent[];
  phase: UiPhase;
  report?: FinalArchitectureReport;
  error?: string;
  briefRejected?: boolean;
  warning?: string;
  summary?: string;
  providersLabel: string;
  budgetLabel?: string;
  clarificationQuestions: string[];
  clarificationAnswers: Record<string, string>;
  onClarificationAnswers: (answers: Record<string, string>) => void;
  selectedAgentId?: string;
  selectedBuildingId?: CampusBuildingId;
  onSelectAgent: (id: string) => void;
  onSelectBuilding: (id: CampusBuildingId) => void;
  onSubmit: (values: ReviewIntake) => void;
  onClarificationSubmit: () => void;
  onClarificationSkip: () => void;
  onDownloadJson: () => void;
  onDownloadMarkdown: () => void;
  onOpenReportTab?: () => void;
  pricingToolCallCount?: number;
  initialBrief?: string;
};

const card =
  "rounded-xl border border-slate-200/80 bg-white p-4 shadow-sm";

const PHASE_LABEL: Record<UiPhase, string> = {
  setup: "Setup",
  running: "In progress",
  clarification: "Clarification",
  results: "Complete",
  error: "Error",
};

function DashboardKpi({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900">
        {value}
      </p>
      {sub ? <p className="text-[11px] text-slate-600">{sub}</p> : null}
    </div>
  );
}

export function SimpleWorkspaceLayout({
  events,
  phase,
  report,
  error,
  briefRejected,
  warning,
  summary,
  providersLabel,
  budgetLabel,
  clarificationQuestions,
  clarificationAnswers,
  onClarificationAnswers,
  selectedAgentId,
  selectedBuildingId,
  onSelectAgent,
  onSelectBuilding,
  onSubmit,
  onClarificationSubmit,
  onClarificationSkip,
  onDownloadJson,
  onDownloadMarkdown,
  onOpenReportTab,
  pricingToolCallCount,
  initialBrief,
}: Props) {
  const recommended = report?.variants.find(
    (v) => v.architecture.id === report.recommendedVariantId,
  );

  const toolCalls = useMemo(
    () => events.filter((e) => e.type === "tool_call").length,
    [events],
  );

  const showStream = events.length > 0 && phase !== "setup";

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-100">
      <div className="shrink-0 border-b border-slate-200 bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto grid max-w-[90rem] grid-cols-2 gap-2 sm:grid-cols-4">
          <DashboardKpi label="Phase" value={PHASE_LABEL[phase]} />
          <DashboardKpi label="Events" value={String(events.length)} />
          <DashboardKpi
            label="Pricing tools"
            value={String(pricingToolCallCount ?? toolCalls)}
          />
          <DashboardKpi
            label="Est. cost"
            value={
              recommended?.cost.totalMonthlyExpectedUsd != null
                ? `$${recommended.cost.totalMonthlyExpectedUsd}`
                : "—"
            }
            sub={recommended ? `${recommended.architecture.provider.toUpperCase()}` : undefined}
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        <div className="mx-auto grid max-w-[90rem] gap-4 p-4 lg:grid-cols-12 lg:p-6">
          {/* Primary — first on mobile */}
          <section className="order-1 space-y-4 lg:col-span-7 xl:col-span-6">
            <div className={`${card} min-h-[14rem]`}>
              {phase === "setup" ? (
                <>
                  <header className="mb-4 border-b border-slate-100 pb-3">
                    <h1 className="text-lg font-semibold text-slate-900">
                      New architecture review
                    </h1>
                    <p className="mt-1 text-sm text-slate-600">
                      Describe your workload once; agents handle requirements, variants,
                      cost, and reviews.
                    </p>
                  </header>
                  <ProjectIntakeChat
                    variant="dashboard"
                    onSubmit={onSubmit}
                    initialDescription={initialBrief}
                  />
                </>
              ) : null}

              {phase === "running" ? (
                <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
                  <span className="inline-flex h-10 w-10 animate-pulse items-center justify-center rounded-full bg-teal-100 text-teal-800">
                    ●
                  </span>
                  <p className="text-lg font-semibold text-slate-900">
                    Review in progress
                  </p>
                  <p className="max-w-md text-sm text-slate-600">
                    Watch handoffs in the right column. Select agents on the map to
                    inspect their activity.
                  </p>
                </div>
              ) : null}

              {phase === "clarification" ? (
                <div className="space-y-4">
                  <header>
                    <h1 className="text-lg font-semibold text-slate-900">
                      Clarification needed
                    </h1>
                    <p className="mt-1 text-sm text-slate-600">
                      A few short answers improve cost and architecture accuracy.
                    </p>
                  </header>
                  {clarificationQuestions.map((question, qIndex) => (
                    <div key={`clarification-q-${qIndex}`}>
                      <label className="mb-1 block text-sm font-medium text-slate-800">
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
                      className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
                      onClick={onClarificationSubmit}
                    >
                      Submit answers
                    </button>
                    <button
                      type="button"
                      className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm text-slate-800 hover:bg-slate-50"
                      onClick={onClarificationSkip}
                    >
                      Skip and use assumptions
                    </button>
                  </div>
                </div>
              ) : null}

              {phase === "error" ? (
                <div
                  className={`rounded-lg border p-4 ${
                    briefRejected
                      ? "border-amber-200 bg-amber-50"
                      : "border-rose-200 bg-rose-50"
                  }`}
                >
                  <h1
                    className={`font-semibold ${
                      briefRejected ? "text-amber-950" : "text-rose-900"
                    }`}
                  >
                    {briefRejected ? "Brief not supported" : "Review failed"}
                  </h1>
                  <p
                    className={`mt-2 text-sm ${
                      briefRejected ? "text-amber-900" : "text-rose-800"
                    }`}
                  >
                    {error}
                  </p>
                  {briefRejected ? (
                    <p className="mt-3 text-xs text-amber-800">
                      Edit your description above and try again — include workload, scale, budget, and
                      AWS/Azure if you care which clouds to compare.
                    </p>
                  ) : null}
                </div>
              ) : null}

              {phase === "results" && report ? (
                <div className="space-y-4">
                  {warning ? (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                      {warning}
                    </p>
                  ) : null}
                  <header>
                    <h1 className="text-lg font-semibold text-slate-900">
                      Review complete
                    </h1>
                    <p className="mt-1 text-sm text-slate-600">
                      Recommended:{" "}
                      <span className="font-medium text-teal-900">
                        {report.recommendedVariantId}
                      </span>
                      {recommended
                        ? ` (${recommended.architecture.provider.toUpperCase()})`
                        : ""}
                    </p>
                  </header>
                  {report.executiveSummary ? (
                    <p className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm leading-relaxed text-slate-800">
                      {report.executiveSummary}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    {onOpenReportTab ? (
                      <button
                        type="button"
                        onClick={onOpenReportTab}
                        className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
                      >
                        Open full report
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={onDownloadJson}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 hover:bg-slate-50"
                    >
                      Download JSON
                    </button>
                    <button
                      type="button"
                      onClick={onDownloadMarkdown}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 hover:bg-slate-50"
                    >
                      Download Markdown
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </section>

          {/* Context rail */}
          <aside className="order-2 space-y-4 lg:col-span-5 xl:col-span-3">
            <section className={card}>
              <h2 className="text-sm font-semibold text-slate-900">Project</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-700 line-clamp-6">
                {summary ?? "No brief yet."}
              </p>
              <dl className="mt-3 grid gap-1 text-xs text-slate-600 sm:grid-cols-2">
                <div>
                  <dt className="font-medium text-slate-800">Providers</dt>
                  <dd>{providersLabel || "—"}</dd>
                </div>
                {budgetLabel ? (
                  <div>
                    <dt className="font-medium text-slate-800">Budget</dt>
                    <dd>{budgetLabel}</dd>
                  </div>
                ) : null}
              </dl>
            </section>
            <section className={card}>
              <h2 className="mb-3 text-sm font-semibold text-slate-900">
                Workflow
              </h2>
              <WorkflowProgress events={events} running={phase === "running"} />
            </section>
            <section className={card}>
              <h2 className="mb-3 text-sm font-semibold text-slate-900">
                Agent map
              </h2>
              <CampusShell
                layout="compact"
                events={events}
                selectedAgentId={selectedAgentId}
                selectedBuildingId={selectedBuildingId}
                onSelectAgent={onSelectAgent}
                onSelectBuilding={onSelectBuilding}
                forceFallback
              />
            </section>
          </aside>

          {/* Intelligence rail — stacks below on tablet */}
          <aside className="order-3 space-y-4 lg:col-span-12 xl:col-span-3 xl:order-3">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-1">
              {showStream ? (
                <section className={`${card} flex max-h-80 flex-col md:max-h-96`}>
                  <h2 className="shrink-0 text-sm font-semibold text-slate-900">
                    Live handoffs
                  </h2>
                  <div className="mt-3 min-h-0 flex-1 overflow-hidden">
                    <AgentHandoffStream
                      events={events}
                      onSelectAgent={onSelectAgent}
                      maxItems={50}
                      className="max-h-64 md:max-h-72"
                    />
                  </div>
                </section>
              ) : null}

              <section className={card}>
                <h2 className="mb-3 text-sm font-semibold text-slate-900">
                  Selected agent
                </h2>
                <AgentDetailsPanel
                  selectedAgentId={selectedAgentId}
                  events={events}
                  report={report}
                />
              </section>

              <section className={card}>
                <h2 className="mb-3 text-sm font-semibold text-slate-900">
                  Pricing activity
                </h2>
                <CostEstimatorActivity events={events} />
              </section>

              <section className={`${card} max-h-80 overflow-hidden md:max-h-96`}>
                <h2 className="mb-3 text-sm font-semibold text-slate-900">
                  Event log
                </h2>
                <ActivityFeed
                  events={events}
                  selectedAgentId={selectedAgentId}
                  onSelectAgent={onSelectAgent}
                />
              </section>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}