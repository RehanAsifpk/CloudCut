"use client";

import type { ArchitectureVariant, LogicalArchitecture } from "@/src/types";

type Props = {
  variants: ArchitectureVariant[];
  recommendedId?: string;
  logicalArchitecture?: LogicalArchitecture;
};

export function ArchitectureDiagram({
  variants,
  recommendedId,
}: Props) {
  return (
    <div className="space-y-6">
      {variants.map((variant, index) => (
        <section
          key={`${variant.id}-${index}`}
          className={`rounded-lg border p-4 ${
            variant.id === recommendedId
              ? "border-teal-600 bg-teal-50/50"
              : "border-slate-200 bg-white"
          }`}
        >
          <h3 className="text-lg font-medium text-slate-900">{variant.name}</h3>
          <p className="text-sm text-slate-600">
            {variant.provider.toUpperCase()} · {variant.strategy}
          </p>
          <p className="mt-2 text-sm text-slate-700">{variant.summary}</p>
          {variant.dataFlowNarrative ? (
            <p className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800">
              <span className="text-xs font-medium uppercase text-slate-500">
                Data flow ·{" "}
              </span>
              {variant.dataFlowNarrative}
            </p>
          ) : null}
          <ul className="mt-4 space-y-2">
            {variant.components.map((component) => (
              <li
                key={component.id}
                className="rounded border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <p className="font-medium text-slate-900">
                  {component.serviceName}
                </p>
                <p className="text-slate-500">
                  Logical: {component.logicalComponentId}
                </p>
                <p className="text-slate-600">{component.purpose}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}