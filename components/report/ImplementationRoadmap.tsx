"use client";

import { listItemKey } from "@/lib/react-list-keys";
import type { FinalArchitectureReport } from "@/src/types";

import { useReportTheme } from "./ReportThemeContext";

type Props = {
  roadmap: FinalArchitectureReport["implementationRoadmap"];
};

export function ImplementationRoadmap({ roadmap }: Props) {
  const light = useReportTheme() === "light";
  const shell = light
    ? "border-slate-200 bg-white"
    : "border-slate-800 bg-slate-900/40";
  const heading = light ? "font-medium text-slate-900" : "font-medium text-slate-100";
  const body = light ? "text-sm text-slate-800" : "text-sm text-slate-300";
  const empty = light ? "text-slate-600" : "text-slate-500";

  const phases = roadmap.filter(
    (phase) => phase.phase.trim().length > 0 && phase.tasks.length > 0,
  );
  if (phases.length === 0) {
    return (
      <p className={`text-sm ${empty}`}>
        No implementation phases were generated for this report.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      {phases.map((phase, phaseIndex) => (
        <section
          key={listItemKey("roadmap-phase", phaseIndex)}
          className={`rounded-lg border p-4 ${shell}`}
        >
          <h3 className={heading}>{phase.phase}</h3>
          <ul className={`mt-2 list-disc space-y-1 pl-5 ${body}`}>
            {phase.tasks.map((task, taskIndex) => (
              <li key={listItemKey(`roadmap-p${phaseIndex}-task`, taskIndex)}>{task}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}