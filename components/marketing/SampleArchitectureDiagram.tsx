const LAYERS = [
  { tier: "Clients", items: ["Web", "Mobile", "Admin"] },
  { tier: "Edge", items: ["CDN", "API gateway"] },
  { tier: "Application", items: ["API", "Auth", "Workers"] },
  { tier: "Data", items: ["Database", "Object storage", "Cache"] },
  { tier: "Operations", items: ["Monitoring", "Secrets", "Pipelines"] },
] as const;

export function SampleArchitectureDiagram() {
  return (
    <figure className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <figcaption className="mb-4 text-center text-sm text-slate-600">
        Logical tiers are mapped to{" "}
        <strong className="font-medium text-slate-900">named AWS or Azure services</strong>{" "}
        per architecture variant.
      </figcaption>
      <div className="mx-auto flex max-w-lg flex-col items-center gap-2">
        {LAYERS.map((layer, i) => (
          <div key={layer.tier} className="flex w-full flex-col items-center">
            <div className="w-full rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                {layer.tier}
              </p>
              <p className="mt-1 text-sm text-slate-800">{layer.items.join(" · ")}</p>
            </div>
            {i < LAYERS.length - 1 ? (
              <span className="my-1 text-slate-300" aria-hidden>
                ▼
              </span>
            ) : null}
          </div>
        ))}
      </div>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-2.5 text-center text-xs font-medium text-orange-950">
          AWS example: CloudFront · Lambda · RDS · S3
        </div>
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-center text-xs font-medium text-blue-950">
          Azure example: Front Door · Functions · PostgreSQL · Blob
        </div>
      </div>
    </figure>
  );
}