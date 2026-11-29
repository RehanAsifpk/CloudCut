"use client";

import { useMemo, useState } from "react";

import {
  ARCHETYPE_LABELS,
  inferStrategyArchetype,
} from "@/lib/variant-strategy-archetype";
import type { FinalArchitectureReport, RequirementsModel } from "@/src/types";

import { listItemKey } from "@/lib/react-list-keys";

import { ArchitectureDiagram } from "./ArchitectureDiagram";
import { CostBreakdown } from "./CostBreakdown";
import { CostMethodology } from "./CostMethodology";
import { ImplementationRoadmap } from "./ImplementationRoadmap";
import { ReviewFindings } from "./ReviewFindings";
import {
  ReportThemeProvider,
  reportSurfaceClass,
  useReportTheme,
} from "./ReportThemeContext";

const BASE_TABS = [
  "Overview",
  "Architecture",
  "Cost",
  "Reviews & Risks",
  "Assumptions",
  "Implementation Plan",
] as const;

type Tab = (typeof BASE_TABS)[number];

function hasImplementationContent(
  roadmap: FinalArchitectureReport["implementationRoadmap"],
): boolean {
  return roadmap.some((phase) => phase.tasks.length > 0 && phase.phase.trim().length > 0);
}

type Props = {
  report: FinalArchitectureReport;
  onDownloadJson: () => void;
  onDownloadMarkdown: () => void;
  pricingToolCallCount?: number;
  theme?: "light" | "dark";
};

export function ReportView({
  report,
  onDownloadJson,
  onDownloadMarkdown,
  pricingToolCallCount,
  theme = "dark",
}: Props) {
  const light = theme === "light";
  const shell = light
    ? "border-slate-200 bg-white text-slate-900"
    : "border-slate-800 bg-slate-900/40 text-slate-100";
  const tabActive = light
    ? "bg-teal-700 text-white"
    : "bg-sky-600 text-white";
  const tabIdle = light
    ? "bg-slate-100 text-slate-700 hover:bg-slate-200"
    : "bg-slate-800 text-slate-300 hover:bg-slate-700";
  const [selectedTab, setTab] = useState<Tab>("Overview");

  const tabs = useMemo(() => {
    if (hasImplementationContent(report.implementationRoadmap)) {
      return [...BASE_TABS];
    }
    return BASE_TABS.filter((t) => t !== "Implementation Plan");
  }, [report.implementationRoadmap]);
  const tab: Tab = tabs.includes(selectedTab) ? selectedTab : "Overview";

  const recommended = useMemo(
    () =>
      report.variants.find(
        (v) => v.architecture.id === report.recommendedVariantId,
      ),
    [report],
  );

  const execBox = light
    ? "rounded-lg border border-sky-200 bg-sky-50 p-3 sm:col-span-2"
    : "rounded-lg border border-sky-900/60 bg-sky-950/20 p-3 sm:col-span-2";
  const execTitle = light ? "text-sm font-medium text-sky-900" : "text-sm font-medium text-sky-200";
  const execBody = light ? "mt-2 text-sm text-slate-800" : "mt-2 text-sm text-slate-200";
  const heading = light ? "text-lg font-semibold text-slate-900" : "text-lg font-semibold text-slate-100";
  const rowPick = light ? "bg-emerald-50" : "bg-emerald-950/30";
  const panel = light
    ? "rounded-lg border border-slate-200 bg-white p-4"
    : "rounded-lg border border-slate-800 p-4";
  const panelTitle = light
    ? "text-sm font-medium text-slate-900"
    : "text-sm font-medium text-slate-100";

  return (
    <ReportThemeProvider theme={theme}>
    <div className={`space-y-4 ${reportSurfaceClass(theme)}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {tabs.map((label) => (
            <button
              key={label}
              type="button"
              onClick={() => setTab(label)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                tab === label ? tabActive : tabIdle
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onDownloadJson}
            className={
              light
                ? "rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-800 hover:bg-slate-100"
                : "rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
            }
          >
            Download JSON
          </button>
          <button
            type="button"
            onClick={onDownloadMarkdown}
            className={
              light
                ? "rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-800 hover:bg-slate-100"
                : "rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
            }
          >
            Download Markdown
          </button>
        </div>
      </div>

      {tab === "Overview" ? (
        <div className={`space-y-4 rounded-lg border p-4 ${shell}`}>
          {report.executiveSummary ? (
            <section className="grid gap-3 sm:grid-cols-2">
              <div className={execBox}>
                <h2 className={execTitle}>Executive summary</h2>
                <p className={execBody}>{report.executiveSummary}</p>
              </div>
            </section>
          ) : null}
          <h2 className={heading}>Recommendation</h2>
          <p className="text-sm text-emerald-300">
            {report.recommendedVariantId}
            {recommended
              ? ` · ${recommended.architecture.provider.toUpperCase()} · ~$${recommended.cost.totalMonthlyExpectedUsd ?? "?"}/mo`
              : ""}
          </p>
          <p className="whitespace-pre-line text-sm text-slate-300">
            {report.recommendationRationale}
          </p>
          <section className="overflow-x-auto">
            <h3 className="text-sm font-medium text-slate-200">Variant comparison</h3>
            <table className="mt-2 w-full min-w-[28rem] text-left text-xs">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-1 pr-2">Variant</th>
                  <th className="py-1 pr-2">Archetype</th>
                  <th className="py-1 pr-2">Cost/mo</th>
                  <th className="py-1 pr-2">Overall</th>
                  <th className="py-1">Top services</th>
                </tr>
              </thead>
              <tbody className="text-slate-300">
                {report.variants.map((v, index) => (
                  <tr
                    key={`${v.architecture.id}-${index}`}
                    className={
                      v.architecture.id === report.recommendedVariantId
                        ? rowPick
                        : ""
                    }
                  >
                    <td className="py-1 pr-2 font-medium text-slate-100">
                      {v.architecture.name}
                    </td>
                    <td className="py-1 pr-2 text-slate-400">
                      {ARCHETYPE_LABELS[inferStrategyArchetype(v.architecture)]}
                    </td>
                    <td className="py-1 pr-2">
                      ${v.cost.totalMonthlyExpectedUsd ?? "?"}
                    </td>
                    <td className="py-1 pr-2">{v.scorecard.overall}</td>
                    <td className="py-1 text-slate-400">
                      {v.architecture.components
                        .slice(0, 3)
                        .map((c) => c.serviceName)
                        .join(", ")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
          {recommended ? (
            <>
              <VisionScoreBreakdown
                scorecard={recommended.scorecard}
                weights={report.scoringWeights}
              />
              <RequirementsCoverageTable rows={recommended.requirementsCoverage} />
            </>
          ) : null}
          <DataWorkloadPanel report={report} recommendedId={report.recommendedVariantId} rowPick={rowPick} />
          <RequirementsIntel requirements={report.requirements} />
          <p className="text-xs text-slate-500">{report.disclaimer}</p>
        </div>
      ) : null}

      {tab === "Architecture" ? (
        <ArchitectureDiagram
          variants={report.variants.map((v) => v.architecture)}
          recommendedId={report.recommendedVariantId}
          logicalArchitecture={report.logicalArchitecture}
        />
      ) : null}

      {tab === "Cost" ? (
        <div className="space-y-6">
          <CostMethodology
            toolCallCount={pricingToolCallCount}
            pricingAssumptions={report.pricingAssumptions}
          />
          <CostBreakdown report={report} />
        </div>
      ) : null}

      {tab === "Reviews & Risks" ? (
        <div className="space-y-6">
          {report.variants.map((v, index) => (
            <section key={`${v.architecture.id}-${index}`} className={panel}>
              <h3 className={panelTitle}>
                {v.architecture.name} · review board
              </h3>
              <AgentReviewSections findings={v.findings} />
            </section>
          ))}
          {report.revisionSummary ? (
            <section className="rounded-lg border border-amber-900/40 bg-amber-950/10 p-4 text-sm text-slate-300">
              <h3 className="text-sm font-medium text-amber-200">
                Revision outcomes
              </h3>
              <p>
                Rounds: {report.revisionSummary.roundsExecuted} · Addressed:{" "}
                {report.revisionSummary.findingsAddressed} · Partial:{" "}
                {report.revisionSummary.findingsPartiallyAddressed} · Unresolved:{" "}
                {report.revisionSummary.findingsUnresolved}
              </p>
            </section>
          ) : null}
          {report.revisionLog && report.revisionLog.length > 0 ? (
            <section className="rounded-lg border border-amber-900/50 bg-amber-950/10 p-4">
              <h3 className="text-sm font-medium text-amber-200">Revision summary</h3>
              <ul className="mt-2 space-y-3 text-sm text-slate-300">
                {report.revisionLog.map((entry) => (
                  <li key={entry.round}>
                    <p className="font-medium text-slate-100">
                      Round {entry.round}: {entry.summary}
                    </p>
                    {entry.verification ? (
                      <p className="mt-1 text-xs text-amber-200/80">
                        {entry.verification}
                      </p>
                    ) : null}
                    <ul className="mt-1 list-disc pl-5 text-slate-400">
                      {entry.changes.map((c, changeIndex) => (
                        <li key={listItemKey(`revision-r${entry.round}-change`, changeIndex)}>
                          {c}
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {report.architectureRevisionEntries &&
          report.architectureRevisionEntries.length > 0 ? (
            <section className="overflow-x-auto rounded-lg border border-slate-800 p-4">
              <h3 className="text-sm font-medium text-slate-200">
                Per-finding revision verification
              </h3>
              <table className="mt-2 w-full min-w-[28rem] text-left text-xs">
                <thead className="text-slate-500">
                  <tr>
                    <th className="py-1 pr-2">Finding</th>
                    <th className="py-1 pr-2">Status</th>
                    <th className="py-1">Verification</th>
                  </tr>
                </thead>
                <tbody className="text-slate-300">
                  {report.architectureRevisionEntries.map((row, index) => (
                    <tr key={`${row.findingTitle}-${index}`}>
                      <td className="py-1 pr-2 text-slate-100">
                        {row.findingTitle}
                      </td>
                      <td className="py-1 pr-2 uppercase">{row.status}</td>
                      <td className="py-1 text-slate-400">{row.verification}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}
          <section className="rounded-lg border border-slate-800 p-4">
            <h3 className="text-sm font-medium text-slate-200">Cross-variant risks</h3>
            <ul className="mt-2 space-y-3 text-sm text-slate-400">
              {report.crossVariantRisks.map((risk, index) => (
                <li
                  key={`cross-risk-${index}-${risk.title}`}
                  className="rounded border border-slate-800 px-3 py-2"
                >
                  <p className="font-medium text-slate-200">
                    {risk.title}
                    <span className="ml-2 text-xs uppercase text-slate-500">
                      {risk.severity}
                    </span>
                  </p>
                  <p className="mt-1 text-slate-400">{risk.description}</p>
                  <p className="mt-1 text-xs text-slate-500">
                    Variants: {risk.affectedVariants.join(", ") || "all"}
                  </p>
                  <p className="mt-2 text-slate-300">
                    <span className="text-slate-500">Recommendation: </span>
                    {risk.recommendation}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}

      {tab === "Assumptions" ? (
        <div className="space-y-4 text-sm text-slate-300">
          <section>
            <h3 className="font-medium text-slate-100">Assumptions</h3>
            <ul className="mt-2 list-disc pl-5">
              {report.assumptions.map((a, i) => (
                <li key={listItemKey("assumption", i)}>{a}</li>
              ))}
            </ul>
          </section>
          <section>
            <h3 className="font-medium text-slate-100">Unresolved questions</h3>
            <ul className="mt-2 list-disc pl-5">
              {report.unresolvedQuestions.map((q, i) => (
                <li key={listItemKey("unresolved", i)}>{q}</li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}

      {tab === "Implementation Plan" ? (
        <ImplementationRoadmap roadmap={report.implementationRoadmap} />
      ) : null}
    </div>
    </ReportThemeProvider>
  );
}

const REVIEW_LENSES = [
  { key: "cost", label: "Cost review" },
  { key: "security_reliability", label: "Security review" },
  { key: "performance", label: "Performance review" },
  { key: "reliability", label: "Reliability review" },
  { key: "critic", label: "Critic review" },
] as const;

function AgentReviewSections({
  findings,
}: {
  findings: FinalArchitectureReport["variants"][number]["findings"];
}) {
  const light = useReportTheme() === "light";
  const detailsShell = light
    ? "rounded border border-slate-200 bg-white"
    : "rounded border border-slate-800";
  const summaryCls = light
    ? "cursor-pointer px-3 py-2 text-xs font-medium uppercase tracking-wide text-slate-600"
    : "cursor-pointer px-3 py-2 text-xs font-medium uppercase tracking-wide text-slate-400";
  const divider = light ? "border-t border-slate-200" : "border-t border-slate-800";

  return (
    <div className="mt-3 space-y-4">
      {REVIEW_LENSES.map((lens) => {
        const slice = findings.filter((f) => f.reviewer === lens.key);
        if (slice.length === 0) {
          return null;
        }
        return (
          <details key={lens.key} className={detailsShell} open>
            <summary className={summaryCls}>
              {lens.label} ({slice.length})
            </summary>
            <div className={`${divider} px-2 py-2`}>
              <ReviewFindings findings={slice} />
            </div>
          </details>
        );
      })}
    </div>
  );
}

function VisionScoreBreakdown({
  scorecard,
  weights,
}: {
  scorecard: FinalArchitectureReport["variants"][number]["scorecard"];
  weights?: Record<string, number>;
}) {
  const dims = [
    "cost",
    "performance",
    "reliability",
    "security",
    "operationalSimplicity",
  ] as const;
  return (
    <section>
      <h3 className="text-sm font-medium text-slate-200">Weighted score breakdown</h3>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        {dims.map((key) => (
          <div
            key={key}
            className="rounded border border-slate-800 px-3 py-2 text-center"
          >
            <p className="text-xs uppercase text-slate-500">
              {key}
              {weights?.[key] !== undefined
                ? ` (${Math.round((weights[key] ?? 0) * 100)}%)`
                : ""}
            </p>
            <p className="text-lg font-semibold text-slate-100">
              {scorecard[key]}
            </p>
          </div>
        ))}
        <div className="rounded border border-emerald-900/60 bg-emerald-950/20 px-3 py-2 text-center sm:col-span-3">
          <p className="text-xs uppercase text-emerald-400">Overall</p>
          <p className="text-2xl font-semibold text-emerald-200">{scorecard.overall}</p>
          <p className="mt-1 text-xs text-slate-400">{scorecard.explanation}</p>
        </div>
      </div>
    </section>
  );
}

function RequirementsCoverageTable({
  rows,
}: {
  rows: FinalArchitectureReport["variants"][number]["requirementsCoverage"];
}) {
  if (rows.length === 0) {
    return null;
  }
  return (
    <section className="overflow-x-auto rounded-lg border border-slate-800 p-3">
      <h3 className="text-sm font-medium text-slate-200">Requirement coverage matrix</h3>
      <table className="mt-2 w-full min-w-[24rem] text-left text-xs">
        <thead className="text-slate-500">
          <tr>
            <th className="py-1 pr-2">Requirement</th>
            <th className="py-1 pr-2">Status</th>
            <th className="py-1">Notes</th>
          </tr>
        </thead>
        <tbody className="text-slate-300">
          {rows.map((row, rowIndex) => (
            <tr key={listItemKey("req-coverage", rowIndex)}>
              <td className="py-1 pr-2 text-slate-100">{row.requirement}</td>
              <td className="py-1 pr-2 uppercase text-slate-400">{row.status.replace("_", " ")}</td>
              <td className="py-1 text-slate-500">{row.explanation}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const FEASIBILITY_TONE: Record<string, string> = {
  within: "text-emerald-300",
  at_risk: "text-amber-300",
  exceeds: "text-rose-300",
  unknown: "text-slate-400",
};

function DataWorkloadPanel({
  report,
  recommendedId,
  rowPick,
}: {
  report: FinalArchitectureReport;
  recommendedId: string;
  rowPick: string;
}) {
  const analysis = report.dataWorkloadAnalysis;
  const feasibility = report.budgetFeasibility ?? [];
  const comparison = report.providerComparison;
  const recommended = report.variants.find((v) => v.architecture.id === recommendedId)?.architecture;
  const alternatives = (recommended?.components ?? []).filter((c) => c.alternativeConsidered);
  if (!analysis && feasibility.length === 0 && !comparison && alternatives.length === 0) return null;
  const sections = analysis
    ? [
        { title: "Workload model", items: analysis.workloadModel },
        { title: "Storage model", items: analysis.storageModel },
        { title: "Processing capacity", items: analysis.processingCapacity },
        { title: "Analytics model", items: analysis.analyticsModel },
      ].filter((s) => s.items.length > 0)
    : [];
  return (
    <section className="space-y-4 rounded-lg border border-slate-800 p-4">
      {sections.length > 0 ? (
        <div>
          <h3 className="text-sm font-medium text-slate-200">Data workload analysis</h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {sections.map((s) => (
              <div key={s.title}>
                <p className="text-xs font-medium uppercase text-slate-500">{s.title}</p>
                <ul className="mt-1 list-disc pl-4 text-xs text-slate-300">
                  {s.items.map((item, i) => (
                    <li key={listItemKey(`dwa-${s.title}`, i)}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {feasibility.length > 0 ? (
        <div className="overflow-x-auto">
          <h3 className="text-sm font-medium text-slate-200">Budget feasibility</h3>
          <table className="mt-2 w-full min-w-[28rem] text-left text-xs">
            <thead className="text-slate-500">
              <tr>
                <th className="py-1 pr-2">Variant</th>
                <th className="py-1 pr-2">Low / expected / high</th>
                <th className="py-1 pr-2">Status</th>
                <th className="py-1">Top drivers</th>
              </tr>
            </thead>
            <tbody className="text-slate-300">
              {feasibility.map((f, i) => (
                <tr key={listItemKey("bf", i)} className={f.variantId === recommendedId ? rowPick : ""}>
                  <td className="py-1 pr-2 text-slate-100">
                    {report.variants.find((v) => v.architecture.id === f.variantId)?.architecture.name ?? f.variantId}
                  </td>
                  <td className="py-1 pr-2">
                    ${f.lowUsd ?? "?"} / ${f.expectedUsd ?? "?"} / ${f.highUsd ?? "?"}
                  </td>
                  <td className={`py-1 pr-2 uppercase ${FEASIBILITY_TONE[f.status]}`}>{f.status.replace("_", " ")}</td>
                  <td className="py-1 text-slate-400">
                    {f.drivers.map((d) => `${d.serviceName} ${d.sharePct}%`).join(", ")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {feasibility
            .filter((f) => f.variantId === recommendedId)
            .map((f) => (
              <div key={`bf-detail-${f.variantId}`} className="mt-2 text-xs text-slate-400">
                <p className="text-slate-300">{f.statement}</p>
                {f.reductions.length > 0 ? (
                  <ul className="mt-1 list-disc pl-4">
                    {f.reductions.map((r, i) => (
                      <li key={listItemKey("bf-red", i)}>
                        {r.option}
                        {r.estimatedSavingsUsd !== undefined ? ` (~$${r.estimatedSavingsUsd}/mo)` : ""} — {r.tradeoff}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {f.notes.map((n, i) => (
                  <p key={listItemKey("bf-note", i)} className="mt-1 text-slate-500">
                    {n}
                  </p>
                ))}
              </div>
            ))}
        </div>
      ) : null}
      {comparison ? (
        <div className="overflow-x-auto">
          <h3 className="text-sm font-medium text-slate-200">AWS vs Azure</h3>
          <p className="mt-1 text-xs text-slate-400">{comparison.summary}</p>
          <table className="mt-2 w-full min-w-[28rem] text-left text-xs">
            <thead className="text-slate-500">
              <tr>
                <th className="py-1 pr-2">Dimension</th>
                <th className="py-1 pr-2">AWS</th>
                <th className="py-1 pr-2">Azure</th>
                <th className="py-1">Edge</th>
              </tr>
            </thead>
            <tbody className="text-slate-300">
              {comparison.rows.map((r, i) => (
                <tr key={listItemKey("pc", i)}>
                  <td className="py-1 pr-2 text-slate-400">{r.dimension}</td>
                  <td className="py-1 pr-2">{r.aws}</td>
                  <td className="py-1 pr-2">{r.azure}</td>
                  <td className="py-1 uppercase text-slate-400">{r.edge}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {alternatives.length > 0 ? (
        <div>
          <h3 className="text-sm font-medium text-slate-200">Service choices and alternatives considered</h3>
          <ul className="mt-1 list-disc pl-4 text-xs text-slate-300">
            {alternatives.map((c) => (
              <li key={`alt-${c.id}`}>
                <span className="text-slate-100">{c.serviceName}</span> — {c.purpose}.{" "}
                <span className="text-slate-400">{c.alternativeConsidered}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

function RequirementsIntel({ requirements }: { requirements: RequirementsModel }) {
  const wi = requirements.workloadInterpretation;
  const lists = [
    { title: "Explicit requirements", items: requirements.explicitRequirements },
    { title: "Inferred requirements", items: requirements.inferredRequirements },
    { title: "Assumptions", items: requirements.assumptions },
    { title: "Unknowns", items: requirements.unknowns },
  ];
  return (
    <section className="rounded-lg border border-slate-800 p-4">
      <h3 className="text-sm font-medium text-slate-200">Requirements analysis</h3>
      <p className="mt-1 text-sm text-slate-400">{requirements.projectSummary}</p>
      {wi ? (
        <div className="mt-3 rounded border border-slate-800 p-3 text-sm">
          <p className="text-xs font-medium uppercase text-slate-500">
            Workload interpretation
          </p>
          {wi.quantities && wi.quantities.length > 0 ? (
            <ul className="mt-1 list-disc pl-4 text-slate-300">
              {wi.quantities.map((q, qIndex) => (
                <li key={listItemKey("wi-q", qIndex)}>{q}</li>
              ))}
            </ul>
          ) : null}
          {wi.corrections && wi.corrections.length > 0 ? (
            <div className="mt-2">
              <p className="text-xs font-medium uppercase text-amber-500/80">Corrected from the brief</p>
              <ul className="mt-1 list-disc pl-4 text-xs text-slate-400">
                {wi.corrections.map((c, cIndex) => (
                  <li key={listItemKey("wi-c", cIndex)}>{c}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {!wi.quantities?.length && Object.keys(wi.explicitMetrics).length > 0 ? (
            <p className="mt-1 text-slate-300">
              Explicit:{" "}
              {Object.entries(wi.explicitMetrics)
                .filter(([, v]) => v !== undefined)
                .map(([k, v]) => `${k}=${v}`)
                .join(", ")}
            </p>
          ) : null}
          {!wi.quantities?.length && Object.keys(wi.derivedMetrics).length > 0 ? (
            <p className="mt-1 text-slate-400">
              Derived:{" "}
              {Object.entries(wi.derivedMetrics)
                .filter(([, v]) => v !== undefined)
                .map(([k, v]) => `${k}=${v}`)
                .join(", ")}
            </p>
          ) : null}
          {wi.notes.map((note, noteIndex) => (
            <p key={listItemKey("wi-note", noteIndex)} className="mt-1 text-xs text-slate-500">
              {note}
            </p>
          ))}
        </div>
      ) : null}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {lists.map(
          (block) =>
            block.items &&
            block.items.length > 0 && (
              <div key={block.title}>
                <p className="text-xs font-medium uppercase text-slate-500">{block.title}</p>
                <ul className="mt-1 list-disc pl-4 text-sm text-slate-300">
                  {block.items.map((item, itemIndex) => (
                    <li key={listItemKey(`req-${block.title}`, itemIndex)}>{item}</li>
                  ))}
                </ul>
              </div>
            ),
        )}
      </div>
    </section>
  );
}