import { ReviewOrchestrationFlow } from "@/components/marketing/ReviewOrchestrationFlow";

export function ArchitectureFlowDiagram() {
  return (
    <div
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
      aria-label="CloudCut review pipeline with designer feedback"
    >
      <ReviewOrchestrationFlow
        animated
        caption="Not a one-way script: Review and Critic can send variants back to designers, then re-cost and re-review before the report."
      />
    </div>
  );
}