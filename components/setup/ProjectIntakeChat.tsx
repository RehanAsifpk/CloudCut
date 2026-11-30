"use client";

import { useEffect, useMemo, useState } from "react";

import {
  buildReviewIntakeFromRaw,
  hasExplicitProviderPreference,
  type ReviewIntake,
} from "@/lib/review-intake";

const DEMO_DESCRIPTION =
  "Background job platform: HTTP API accepts work items, workers process them with a queue and relational database. About 5,000 job runs per month, US region, budget around $400/month. Compare AWS and Azure.";

type Props = {
  disabled?: boolean;
  onSubmit: (values: ReviewIntake) => void;
  /** Light dashboard styling for Simple workspace; default canvas overlay on 3D. */
  variant?: "canvas" | "dashboard";
  /** From homepage preset chips (`/app?preset=…`). */
  initialDescription?: string;
};

export function ProjectIntakeChat({
  disabled,
  onSubmit,
  variant = "canvas",
  initialDescription,
}: Props) {
  const dash = variant === "dashboard";
  const [description, setDescription] = useState(initialDescription ?? "");
  const [focused, setFocused] = useState(Boolean(initialDescription?.trim()));

  useEffect(() => {
    if (initialDescription?.trim()) {
      setDescription(initialDescription);
      setFocused(true);
    }
  }, [initialDescription]);

  const preview = useMemo(() => {
    const trimmed = description.trim();
    if (trimmed.length < 10) {
      return null;
    }
    const intake = buildReviewIntakeFromRaw(trimmed);
    const explicitCloud = hasExplicitProviderPreference(trimmed);
    const hints: string[] = [];
    if (explicitCloud) {
      hints.push(intake.providers.join(" + ").toUpperCase());
    }
    if (intake.monthlyBudgetUsd !== undefined) {
      hints.push(`~$${intake.monthlyBudgetUsd}/mo`);
    }
    if (intake.preferredRegions.length > 0) {
      hints.push("regions inferred");
    }
    if (intake.peakConcurrentUsers !== undefined) {
      hints.push(`~${intake.peakConcurrentUsers.toLocaleString()} users`);
    }
    if (intake.skipClarification) {
      hints.push("skipping clarification");
    } else if (hints.length > 0 || explicitCloud) {
      hints.push("may ask clarifying questions");
    }
    const hasSignal =
      explicitCloud ||
      intake.monthlyBudgetUsd !== undefined ||
      intake.preferredRegions.length > 0 ||
      intake.peakConcurrentUsers !== undefined ||
      intake.skipClarification;
    if (!hasSignal) {
      return null;
    }
    return {
      intake,
      explicitCloud,
      line: hints.join(" · "),
    };
  }, [description]);

  function submit() {
    const trimmed = description.trim();
    if (trimmed.length < 10) {
      return;
    }
    onSubmit(buildReviewIntakeFromRaw(trimmed));
  }

  const showPlaceholder = !focused && description.length === 0;

  return (
    <div
      className={`pointer-events-auto w-full space-y-3 ${dash ? "max-w-none" : "max-w-xl"}`}
    >
      {dash ? (
        <div className="flex w-full items-start gap-3 rounded-xl border border-sky-200 bg-sky-50 p-3 shadow-sm">
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-teal-700 text-lg text-white"
            aria-hidden
          >
            💬
          </span>
          <article className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-teal-900">Requirements Analyst</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-700">
              Write one plain-English brief: what you are building, expected scale
              or traffic, monthly budget, target regions, and whether to compare{" "}
              <span className="whitespace-nowrap">AWS</span>, Azure, or both. We
              turn it into structured requirements and ask at most three follow-ups
              when something important is missing.
            </p>
          </article>
        </div>
      ) : (
        <button
          type="button"
          className="flex w-full items-start gap-3 rounded-2xl border border-slate-700/80 bg-slate-950/90 p-3 text-left shadow-xl backdrop-blur-md transition hover:border-sky-800/60"
          onClick={() => setFocused(true)}
        >
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sky-600/90 text-lg"
            aria-hidden
          >
            💬
          </span>
          <article className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-sky-100">Requirements Analyst</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-100">
              Write one plain-English brief: what you are building, expected scale
              or traffic, monthly budget, target regions, and whether to compare{" "}
              AWS, Azure, or both. We ask at most three follow-ups if needed.
            </p>
          </article>
        </button>
      )}

      <label
        className={`ml-1 block text-[10px] font-semibold uppercase tracking-wide ${
          dash ? "text-slate-600" : "text-slate-500"
        }`}
      >
        Your brief (raw description)
      </label>
      <div
        className={`w-full rounded-xl border px-4 py-3 text-left shadow-sm transition ${
          dash
            ? showPlaceholder
              ? "border-dashed border-slate-300 bg-white hover:border-teal-300"
              : "border-slate-300 bg-white"
            : showPlaceholder
              ? "border-dashed border-sky-700/50 bg-slate-900/70 hover:border-sky-600 hover:bg-slate-900/90 shadow-lg backdrop-blur-md"
              : "border-slate-600 bg-slate-950/95 shadow-lg backdrop-blur-md"
        }`}
      >
        {showPlaceholder ? (
          <button
            type="button"
            className={`flex w-full items-center gap-2 text-left text-sm ${
              dash ? "text-slate-600" : "text-slate-400"
            }`}
            onClick={() => setFocused(true)}
          >
            <span className="text-base" aria-hidden>
              ✏️
            </span>
            Tap to enter your project brief…
          </button>
        ) : null}
        <textarea
          className={`min-h-[7rem] w-full resize-y bg-transparent text-sm outline-none ${
            dash
              ? "text-slate-900 placeholder:text-slate-400"
              : "text-slate-100 placeholder:text-slate-600"
          } ${showPlaceholder ? "mt-2" : ""}`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onFocus={() => setFocused(true)}
          disabled={disabled}
          placeholder="Example: B2B SaaS with multi-tenant auth, Postgres, file uploads, $500/mo budget, EU data residency, compare AWS vs Azure…"
          rows={5}
        />
      </div>

      <div
        className={`flex flex-wrap items-center gap-2 text-xs ${
          dash ? "text-slate-600" : "text-slate-500"
        }`}
      >
        <button
          type="button"
          className={
            dash
              ? "rounded-full border border-slate-300 bg-white px-3 py-1 text-slate-700 hover:border-teal-400 hover:text-teal-900"
              : "rounded-full border border-slate-700 px-3 py-1 text-slate-400 hover:border-slate-600 hover:text-slate-200"
          }
          disabled={disabled}
          onClick={() => {
            setDescription(DEMO_DESCRIPTION);
            setFocused(true);
          }}
        >
          Load example brief
        </button>
        <span className="hidden sm:inline">
          Tip: say &quot;$300/mo&quot;, &quot;AWS only&quot;, or &quot;compare both clouds&quot;
        </span>
      </div>

      {preview ? (
        <p
          className={`rounded-lg border px-3 py-2 text-[11px] leading-relaxed ${
            dash
              ? "border-slate-200 bg-slate-50 text-slate-700"
              : "border-slate-700 bg-slate-900/80 text-slate-200"
          }`}
        >
          {preview.explicitCloud ? "Detected: " : "Parsed from brief: "}
          {preview.line}
          {!preview.explicitCloud ? (
            <span
              className={`mt-1 block ${dash ? "text-slate-500" : "text-slate-400"}`}
            >
              Cloud scope defaults to AWS and Azure comparison unless you name a
              provider.
            </span>
          ) : null}
        </p>
      ) : null}

      <button
        type="button"
        disabled={disabled || description.trim().length < 10}
        onClick={submit}
        className={`w-full rounded-xl py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40 ${
          dash
            ? "bg-teal-700 hover:bg-teal-800 shadow-sm"
            : "bg-sky-600 shadow-lg shadow-sky-900/40 hover:bg-sky-500"
        }`}
      >
        Send to agent board →
      </button>
    </div>
  );
}