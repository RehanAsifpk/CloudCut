/**
 * Homepage report card styled like ReportView Overview (sample numbers).
 */
export function HeroSampleOutputPreview() {
  const tabs = [
    "Overview",
    "Architecture",
    "Cost",
    "Reviews & Risks",
    "Assumptions",
  ] as const;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm ring-1 ring-slate-900/5 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Architecture report</h2>
          <p className="mt-0.5 text-[11px] text-slate-500">Session 5f3865f4 · sample output</p>
        </div>
        <div className="flex gap-1.5">
          <span className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] text-slate-600">
            JSON
          </span>
          <span className="rounded-lg border border-slate-200 px-2 py-1 text-[10px] text-slate-600">
            Markdown
          </span>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {tabs.map((label, i) => (
          <span
            key={label}
            className={`rounded-full px-2.5 py-1 text-[10px] font-medium ${
              i === 0 ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-600"
            }`}
          >
            {label}
          </span>
        ))}
      </div>

      <div className="mt-3 rounded-lg border border-sky-200 bg-sky-50 p-3">
        <h3 className="text-xs font-medium text-sky-900">Executive summary</h3>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-800">
          Background job API with queue workers and PostgreSQL; AWS and Azure variants priced
          via catalogue tools with findings on throughput, resilience, and monthly budget.
        </p>
      </div>

      <h3 className="mt-4 text-sm font-semibold text-slate-900">Recommendation</h3>
      <p className="mt-1 text-xs font-medium text-emerald-700">
        azure-balanced-1 · AZURE · ~$74/mo
      </p>
      <p className="mt-2 text-xs leading-relaxed text-slate-600">
        Managed queue and database cover stated job volume with headroom under the budget;
        trade-off is higher baseline cost versus the serverless AWS option for sporadic load.
      </p>

      <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
        <h3 className="border-b border-slate-100 bg-slate-50 px-2 py-1.5 text-[10px] font-medium text-slate-700">
          Variant comparison
        </h3>
        <table className="w-full min-w-[280px] text-left text-[10px]">
          <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
            <tr>
              <th className="px-2 py-1.5 font-medium">Variant</th>
              <th className="px-2 py-1.5 font-medium">Archetype</th>
              <th className="px-2 py-1.5 font-medium">Cost/mo</th>
              <th className="px-2 py-1.5 font-medium">Overall</th>
            </tr>
          </thead>
          <tbody className="text-slate-700">
            <VariantRow
              name="Container Apps pipeline"
              archetype="Queue-resilient"
              cost="74"
              overall="81"
              pick
            />
            <VariantRow
              name="AWS serverless batch"
              archetype="Serverless"
              cost="14"
              overall="76"
            />
            <VariantRow
              name="AWS balanced"
              archetype="Balanced"
              cost="90"
              overall="74"
            />
          </tbody>
        </table>
      </div>
    </div>
  );
}

function VariantRow({
  name,
  archetype,
  cost,
  overall,
  pick,
}: {
  name: string;
  archetype: string;
  cost: string;
  overall: string;
  pick?: boolean;
}) {
  return (
    <tr className={pick ? "bg-emerald-50/90" : "border-t border-slate-100"}>
      <td className="px-2 py-1.5 font-medium text-slate-900">{name}</td>
      <td className="px-2 py-1.5 text-slate-500">{archetype}</td>
      <td className="px-2 py-1.5 tabular-nums">${cost}</td>
      <td className="px-2 py-1.5 tabular-nums">{overall}</td>
    </tr>
  );
}