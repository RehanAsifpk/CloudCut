const LAYERS = [
  {
    title: "Browser workspace",
    items: ["Brief form & clarifications", "Chunked `POST /api/review/step`", "Event log + 3D campus"],
  },
  {
    title: "Next.js application",
    items: [
      "Orchestrator — `executeReviewWorkflowStep` (+ `design_revision` feedback loop)",
      "Workflow state in JSON (no database)",
      "Critic can return work to AWS/Azure Designers, then re-cost & re-review",
    ],
  },
  {
    title: "Agent layer",
    items: [
      "11 specialized agents (LLM via LiteLLM)",
      "Cost Estimator — pricing tools only",
      "Reviewers + critic → designer rework → optional catalogue patch",
    ],
  },
  {
    title: "Data & catalogues",
    items: [
      "AWS / Azure service & rate snapshots",
      "Deterministic cost formulas",
      "Synthetic public workloads only",
    ],
  },
] as const;

export function SystemArchitectureDiagram() {
  return (
    <div className="space-y-3" aria-label="CloudCut system architecture">
      {LAYERS.map((layer, index) => (
        <div key={layer.title} className="flex flex-col items-center">
          <article className="w-full rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-[#0b3d6d]">{layer.title}</h3>
            <ul className="mt-2 space-y-1 text-sm text-slate-600">
              {layer.items.map((item) => (
                <li key={item} className="flex gap-2">
                  <span className="text-slate-400">•</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </article>
          {index < LAYERS.length - 1 ? (
            <span
              className="my-1 flex h-8 items-center text-slate-400 motion-safe:animate-[flowArrow_1.6s_ease-in-out_infinite]"
              aria-hidden
            >
              ↓
            </span>
          ) : null}
        </div>
      ))}
    </div>
  );
}