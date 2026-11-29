"use client";

export type WorkspaceViewMode = "3d" | "simple";

type Props = {
  mode: WorkspaceViewMode;
  onChange: (mode: WorkspaceViewMode) => void;
};

export function ViewModeToggle({ mode, onChange }: Props) {
  return (
    <div
      className="inline-flex rounded-lg border border-slate-300 bg-slate-100 p-0.5 text-xs"
      role="tablist"
      aria-label="Workspace view"
    >
      <button
        type="button"
        role="tab"
        aria-selected={mode === "3d"}
        className={`rounded-md px-3 py-1.5 font-medium transition ${
          mode === "3d"
            ? "bg-teal-700 text-white shadow-sm"
            : "text-slate-700 hover:bg-white hover:text-slate-900"
        }`}
        onClick={() => onChange("3d")}
      >
        3D campus
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={mode === "simple"}
        className={`rounded-md px-3 py-1.5 font-medium transition ${
          mode === "simple"
            ? "bg-teal-700 text-white shadow-sm"
            : "text-slate-700 hover:bg-white hover:text-slate-900"
        }`}
        onClick={() => onChange("simple")}
      >
        Simple
      </button>
    </div>
  );
}