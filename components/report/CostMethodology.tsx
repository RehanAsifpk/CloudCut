"use client";

import { listItemKey } from "@/lib/react-list-keys";
import { PRICING_TOOL_NAMES } from "@/src/pricing/pricing-tools";

import { useReportTheme, type ReportThemeMode } from "./ReportThemeContext";

type Props = {
  toolCallCount?: number;
  pricingAssumptions?: string[];
  /** Override theme when used outside ReportThemeProvider (e.g. marketing page). */
  theme?: ReportThemeMode;
};

const LIMITATIONS = [
  "Bundled catalogue snapshots — not live AWS/Azure list prices.",
  "Usage heuristics from your brief; real billing adds data transfer, support tiers, and third-party SaaS.",
  "Multi-region failover and burst traffic can exceed high estimates.",
  "Taxes, reservations, and enterprise discounts are not modeled.",
] as const;

export function CostMethodology({
  toolCallCount,
  pricingAssumptions,
  theme,
}: Props) {
  const ctxTheme = useReportTheme();
  const light = (theme ?? ctxTheme) === "light";
  const shell = light
    ? "border-slate-200 bg-white text-slate-800"
    : "border-slate-800 bg-slate-900/40 text-slate-300";
  const heading = light ? "text-slate-900" : "text-slate-100";
  const sub = light ? "text-slate-800" : "text-slate-200";
  const muted = light ? "text-slate-600" : "text-slate-400";
  const code = light ? "text-emerald-800" : "text-emerald-300";
  const callout = light
    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
    : "border-emerald-900/50 bg-emerald-950/30 text-emerald-100";

  return (
    <section className={`space-y-4 rounded-lg border p-4 text-sm ${shell}`}>
      <h3 className={`text-base font-semibold ${heading}`}>
        How CloudCut calculates cost
      </h3>
      <p>
        Dollar amounts are never guessed by the LLM. The{" "}
        <strong className={heading}>Cost Estimator agent</strong> must call pricing
        tools backed by in-repo service catalogues (indicative unit rates + formulas).
      </p>
      <ul className={`list-disc space-y-1 pl-5 ${muted}`}>
        {PRICING_TOOL_NAMES.map((name) => (
          <li key={name}>
            <code className={code}>{name}</code>
          </li>
        ))}
      </ul>
      <p className={muted}>
        Each line item in the breakdown shows a <strong>formula description</strong> and
        expected monthly range (low / expected / high). Estimate quality is marked as
        illustrative, indicative, or incomplete when catalogue coverage is missing.
      </p>
      {toolCallCount !== undefined && toolCallCount > 0 ? (
        <p className={`rounded border px-3 py-2 text-xs ${callout}`}>
          This session: <strong>{toolCallCount}</strong> live pricing tool call
          {toolCallCount === 1 ? "" : "s"} streamed during review.
        </p>
      ) : null}
      {pricingAssumptions && pricingAssumptions.length > 0 ? (
        <div>
          <h4 className={`font-medium ${sub}`}>Workload assumptions for this review</h4>
          <ul className={`mt-2 list-disc space-y-1 pl-5 text-xs ${muted}`}>
            {pricingAssumptions.map((line, index) => (
              <li key={listItemKey("pricing-assumption", index)}>{line}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <div>
        <h4 className={`font-medium ${sub}`}>Accuracy boundaries</h4>
        <ul className={`mt-2 list-disc space-y-1 pl-5 text-xs ${muted}`}>
          {LIMITATIONS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}