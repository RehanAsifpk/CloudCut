"use client";

import { ORCHESTRATOR_LABEL } from "@/lib/marketing/agent-pipeline-stages";
import { ReviewOrchestrationFlow } from "@/components/marketing/ReviewOrchestrationFlow";

export function AgentPipelineAnimation() {
  return (
    <section
      id="pipeline"
      className="border-b border-slate-200 bg-gradient-to-b from-white to-slate-50 py-8 sm:py-10"
      aria-label="CloudCut agent pipeline"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">
            Live review pipeline
          </p>
          <p className="text-xs text-slate-500">{ORCHESTRATOR_LABEL}</p>
        </div>

        <div className="mt-4">
          <ReviewOrchestrationFlow
            animated
            interactive
            caption="Each box is one orchestrated API step. The amber path drops from Review/Critic into designer rework, then re-enters at Cloud variants before costing runs again."
          />
        </div>
      </div>
    </section>
  );
}