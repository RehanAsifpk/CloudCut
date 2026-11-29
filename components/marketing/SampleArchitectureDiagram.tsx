const LAYERS = [
  { tier: "Clients", items: ["Web / mobile", "Admin"] },
  { tier: "Edge", items: ["CDN", "WAF / API gateway"] },
  { tier: "Application", items: ["API / serverless", "Auth", "Workers"] },
  { tier: "Data", items: ["Relational DB", "Object storage", "Cache"] },
  { tier: "Ops", items: ["Monitoring", "Secrets", "CI/CD"] },
] as const;

export function SampleArchitectureDiagram() {
  return (
    <figure className="rounded-2xl border border-slate-700/80 bg-gradient-to-b from-slate-900/80 to-slate-950 p-6">
      <figcaption className="mb-4 text-center text-sm text-slate-400">
        Reference shape CloudCut maps to{" "}
        <strong className="text-slate-200">real catalogue services</strong> per
        variant (AWS or Azure).
      </figcaption>
      <div className="mx-auto flex max-w-lg flex-col items-center gap-2">
        {LAYERS.map((layer, i) => (
          <div key={layer.tier} className="flex w-full flex-col items-center">
            <div className="w-full rounded-xl border border-sky-900/50 bg-slate-800/60 px-4 py-3 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-sky-400/90">
                {layer.tier}
              </p>
              <p className="mt-1 text-sm text-slate-200">
                {layer.items.join(" · ")}
              </p>
            </div>
            {i < LAYERS.length - 1 ? (
              <span className="my-1 text-slate-600" aria-hidden>
                ▼
              </span>
            ) : null}
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-orange-900/40 bg-orange-950/20 px-3 py-2 text-center text-xs text-orange-100">
          AWS path: CloudFront · Lambda · RDS · S3…
        </div>
        <div className="rounded-lg border border-blue-900/40 bg-blue-950/20 px-3 py-2 text-center text-xs text-blue-100">
          Azure path: Front Door · Functions · PostgreSQL · Blob…
        </div>
      </div>
    </figure>
  );
}