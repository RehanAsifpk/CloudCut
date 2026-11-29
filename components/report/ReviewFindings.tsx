"use client";

import type { ReviewFinding } from "@/src/types";

import { useReportTheme } from "./ReportThemeContext";

type Props = {
  findings: ReviewFinding[];
};

const SEVERITY_DARK: Record<ReviewFinding["severity"], string> = {
  info: "border-slate-700 text-slate-300",
  low: "border-sky-900 text-sky-300",
  medium: "border-amber-900 text-amber-300",
  high: "border-orange-900 text-orange-300",
  critical: "border-rose-900 text-rose-300",
};

const SEVERITY_LIGHT: Record<ReviewFinding["severity"], string> = {
  info: "border-slate-200 bg-slate-50 text-slate-900",
  low: "border-sky-200 bg-sky-50 text-sky-950",
  medium: "border-amber-200 bg-amber-50 text-amber-950",
  high: "border-orange-200 bg-orange-50 text-orange-950",
  critical: "border-rose-200 bg-rose-50 text-rose-950",
};

export function ReviewFindings({ findings }: Props) {
  const light = useReportTheme() === "light";
  const severityMap = light ? SEVERITY_LIGHT : SEVERITY_DARK;
  const reviewerBadge = light
    ? "rounded bg-slate-200 px-1.5 py-0.5 text-xs font-medium uppercase text-slate-800"
    : "rounded bg-slate-800 px-1.5 py-0.5 text-xs font-medium uppercase text-slate-100";
  const blockerBadge = light
    ? "rounded bg-rose-100 px-1.5 py-0.5 text-xs font-medium text-rose-900"
    : "rounded bg-rose-950 px-1.5 py-0.5 text-xs text-rose-200";
  const body = light ? "mt-1 text-slate-800" : "mt-1 text-slate-300";
  const reco = light ? "mt-2 text-slate-700" : "mt-2 text-slate-400";
  const recoLabel = light ? "text-slate-600" : "text-slate-500";

  if (findings.length === 0) {
    return (
      <p className={`text-sm ${light ? "text-slate-600" : "text-slate-500"}`}>
        No findings recorded.
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {findings.map((finding, index) => (
        <li
          key={`${finding.title}-${index}`}
          className={`rounded-lg border px-3 py-2 text-sm ${severityMap[finding.severity]}`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{finding.title}</span>
            <span className={reviewerBadge}>
              {finding.reviewer.replace("_", " ")}
            </span>
            {finding.blocksRecommendation ? (
              <span className={blockerBadge}>Blocker</span>
            ) : null}
          </div>
          <p className={body}>{finding.description}</p>
          <p className={reco}>
            <span className={recoLabel}>Recommendation: </span>
            {finding.recommendation}
          </p>
        </li>
      ))}
    </ul>
  );
}