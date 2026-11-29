"use client";

import { CAMPUS_CAMERA_DEFAULT } from "@/components/campus/CampusCameraRig";

type Props = {
  zoom: number;
  onZoom: (next: number) => void;
  onReset: () => void;
  follow?: boolean;
  onToggleFollow?: () => void;
};

const DEFAULT_ZOOM = CAMPUS_CAMERA_DEFAULT.zoom;
const { minZoom, maxZoom } = CAMPUS_CAMERA_DEFAULT;

export function CampusZoomDock({ zoom, onZoom, onReset, follow, onToggleFollow }: Props) {
  const pct = Math.round((zoom / DEFAULT_ZOOM) * 100);

  return (
    <div className="campus-overlay pointer-events-auto absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/30 bg-slate-950/95 px-2 py-1.5 text-xs text-white shadow-xl backdrop-blur-md">
      <button
        type="button"
        className="rounded-full px-2.5 py-1 font-medium hover:bg-white/15"
        aria-label="Zoom out"
        onClick={() => onZoom(Math.max(minZoom, zoom - 2))}
      >
        −
      </button>
      <span className="min-w-[3.2rem] text-center font-medium tabular-nums">{pct}%</span>
      <button
        type="button"
        className="rounded-full px-2.5 py-1 hover:bg-white/10"
        aria-label="Zoom in"
        onClick={() => onZoom(Math.min(maxZoom, zoom + 2))}
      >
        +
      </button>
      <span className="mx-1 h-4 w-px bg-white/30" />
      <button
        type="button"
        className="rounded-full px-2.5 py-1 font-medium hover:bg-white/15"
        onClick={onReset}
      >
        Reset view
      </button>
      {onToggleFollow ? (
        <button
          type="button"
          aria-pressed={follow}
          title="Keep the camera on the building where agents are working"
          className={`rounded-full px-2.5 py-1 font-medium ${
            follow ? "bg-sky-500 text-slate-950 hover:bg-sky-400" : "hover:bg-white/15"
          }`}
          onClick={onToggleFollow}
        >
          {follow ? "Following" : "Follow action"}
        </button>
      ) : null}
      <span className="ml-1 hidden text-[10px] font-medium text-white/85 sm:inline">
        Drag orbit · Scroll zoom · Right-drag pan
      </span>
    </div>
  );
}

export { DEFAULT_ZOOM };