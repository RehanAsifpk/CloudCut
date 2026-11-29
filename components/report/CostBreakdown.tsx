"use client";

import { listItemKey } from "@/lib/react-list-keys";
import type { FinalArchitectureReport } from "@/src/types";

import { useReportTheme } from "./ReportThemeContext";

function formatAssumptionValue(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return "—";
  }
  if (typeof value === "number") {
    return Number.isInteger(value) ? value.toLocaleString() : value.toFixed(4);
  }
  return value;
}

type Props = {
  report: FinalArchitectureReport;
  variantId?: string;
};

export function CostBreakdown({ report, variantId }: Props) {
  const light = useReportTheme() === "light";
  const shell = light
    ? "border-slate-200 bg-white"
    : "border-slate-800 bg-slate-900/40";
  const heading = light ? "font-medium text-slate-900" : "font-medium text-slate-100";
  const meta = light ? "text-slate-600" : "text-slate-400";
  const total = light ? "text-emerald-800" : "text-emerald-300";
  const lineShell = light
    ? "border-slate-200 bg-slate-50"
    : "border-slate-800";
  const lineTitle = light ? "font-medium text-slate-900" : "font-medium text-slate-200";
  const body = light ? "text-slate-700" : "text-slate-400";
  const amount = light ? "text-slate-800" : "text-slate-300";
  const warn = light ? "text-amber-800" : "text-amber-300";

  const confidenceClass = (
    level: string | undefined,
  ): string => {
    if (level === "low") {
      return light
        ? "rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium uppercase text-amber-900"
        : "rounded bg-amber-950/50 px-1.5 py-0.5 text-xs uppercase text-amber-200";
    }
    if (level === "high") {
      return light
        ? "rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-medium uppercase text-emerald-900"
        : "rounded bg-emerald-950/40 px-1.5 py-0.5 text-xs uppercase text-emerald-200";
    }
    return light
      ? "rounded bg-slate-200 px-1.5 py-0.5 text-xs font-medium uppercase text-slate-800"
      : "rounded bg-slate-800 px-1.5 py-0.5 text-xs uppercase text-slate-400";
  };

  const variants = variantId
    ? report.variants.filter((v) => v.architecture.id === variantId)
    : report.variants;

  return (
    <div className="space-y-6">
      {variants.map((entry, index) => (
        <section
          key={`${entry.architecture.id}-${index}`}
          className={`rounded-lg border p-4 ${shell}`}
        >
          <h3 className={heading}>
            {entry.architecture.name}{" "}
            <span className={meta}>
              ({entry.cost.region} · {entry.cost.estimateQuality} · snapshot{" "}
              {entry.cost.pricingSnapshotDate})
            </span>
          </h3>
          <p className={`mt-1 text-sm ${total}`}>
            Expected: ${entry.cost.totalMonthlyExpectedUsd ?? "—"}/mo · Low: $
            {entry.cost.totalMonthlyLowUsd ?? "—"} · High: $
            {entry.cost.totalMonthlyHighUsd ?? "—"}
          </p>
          <ul className="mt-4 space-y-3">
            {entry.cost.components.map((line) => (
              <li
                key={line.componentId}
                className={`rounded border px-3 py-2 text-sm ${lineShell}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <p className={lineTitle}>{line.serviceName}</p>
                  {line.estimateConfidence ? (
                    <span className={confidenceClass(line.estimateConfidence)}>
                      {line.estimateConfidence} confidence
                    </span>
                  ) : null}
                  <span className={`text-xs ${meta}`}>
                    source: {line.pricingSourceLabel}
                  </span>
                </div>
                <p className={`mt-1 ${body}`}>{line.formulaDescription}</p>
                <p className={`mt-1 ${amount}`}>
                  ${line.monthlyExpectedUsd ?? "—"}/mo expected
                </p>
                {Object.keys(line.usageAssumptions).length > 0 ? (
                  <dl className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
                    {Object.entries(line.usageAssumptions).map(([key, value], assumptionIndex) => (
                      <div
                        key={listItemKey(`${line.componentId}-assumption`, assumptionIndex)}
                        className={`flex gap-2 ${meta}`}
                      >
                        <dt className="shrink-0 font-mono">{key}</dt>
                        <dd>{formatAssumptionValue(value)}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
                {line.warnings && line.warnings.length > 0 ? (
                  <ul className={`mt-2 list-disc pl-5 text-xs ${warn}`}>
                    {line.warnings.map((w, wIndex) => (
                      <li key={listItemKey(`${line.componentId}-warn`, wIndex)}>{w}</li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
          {entry.cost.exclusions.length > 0 ? (
            <details className={`mt-3 text-xs ${meta}`}>
              <summary className={`cursor-pointer ${body}`}>
                Exclusions from estimate
              </summary>
              <ul className="mt-1 list-disc pl-5">
                {entry.cost.exclusions.map((ex, exIndex) => (
                  <li key={listItemKey(`${entry.architecture.id}-excl`, exIndex)}>{ex}</li>
                ))}
              </ul>
            </details>
          ) : null}
          {entry.cost.warnings.length > 0 ? (
            <ul className={`mt-3 list-disc pl-5 text-xs ${warn}`}>
              {entry.cost.warnings.map((w, wIndex) => (
                <li key={listItemKey(`${entry.architecture.id}-vwarn`, wIndex)}>{w}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ))}
    </div>
  );
}