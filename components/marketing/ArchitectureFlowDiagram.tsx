const STAGES = [
  { id: "you", label: "Your idea", sub: "Plain English brief" },
  { id: "req", label: "Requirements", sub: "Structured model" },
  { id: "logical", label: "Logical design", sub: "Cloud-neutral" },
  { id: "variants", label: "AWS / Azure variants", sub: "Catalogue services" },
  { id: "cost", label: "Cost tools", sub: "Catalogue pricing" },
  { id: "review", label: "Peer review", sub: "Perf · security" },
  { id: "report", label: "Recommendation", sub: "Scores & roadmap" },
] as const;

export function ArchitectureFlowDiagram() {
  return (
    <div
      className="overflow-x-auto rounded-2xl border border-slate-700/80 bg-slate-900/50 p-4 sm:p-6"
      aria-label="CloudCut review pipeline"
    >
      <div className="flex min-w-[640px] items-stretch gap-1 sm:gap-2">
        {STAGES.map((stage, i) => (
          <div key={stage.id} className="flex flex-1 items-center gap-1 sm:gap-2">
            <div className="flex flex-1 flex-col rounded-xl border border-sky-800/40 bg-gradient-to-b from-slate-800/80 to-slate-900/90 px-2 py-3 text-center sm:px-3">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-400/90">
                {i + 1}
              </span>
              <span className="mt-1 text-xs font-semibold text-slate-100 sm:text-sm">
                {stage.label}
              </span>
              <span className="mt-0.5 text-[10px] text-slate-500 sm:text-xs">
                {stage.sub}
              </span>
            </div>
            {i < STAGES.length - 1 ? (
              <span
                className="shrink-0 text-slate-600"
                aria-hidden
              >
                →
              </span>
            ) : null}
          </div>
        ))}
      </div>
      <p className="mt-4 text-center text-xs text-slate-500">
        Eleven specialized agents orchestrate this pipeline — you watch it live on the
        3D campus.
      </p>
    </div>
  );
}