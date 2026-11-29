"use client";

import { useEffect, useState } from "react";

import type { CampusRevision } from "@/src/campus/campus-artifacts";

const VISIBLE_MS = 7000;
const MAX_ROUNDS = 2;

/** Mount with `key={revision.sequence}` so each new round restarts the banner. */
export function RevisionBanner({ revision, live }: { revision: CampusRevision; live: boolean }) {
  const [visible, setVisible] = useState(live);

  useEffect(() => {
    if (!visible) return;
    const t = window.setTimeout(() => setVisible(false), VISIBLE_MS);
    return () => window.clearTimeout(t);
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      role="status"
      className="campus-overlay pointer-events-none absolute left-1/2 top-14 z-20 w-[min(92vw,30rem)] -translate-x-1/2 animate-[fadeIn_0.3s_ease-out] rounded-xl border border-amber-300/60 bg-slate-950/95 px-4 py-2.5 text-white shadow-2xl backdrop-blur-md"
    >
      <p className="text-[11px] font-semibold uppercase tracking-widest text-amber-300">
        Revision {revision.round}/{MAX_ROUNDS} · Critic-driven fix applied
      </p>
      {revision.changes.length > 0 ? (
        <ul className="mt-1 space-y-0.5 text-xs text-slate-200">
          {revision.changes.slice(0, 3).map((c) => (
            <li key={c} className="line-clamp-1">
              • {c}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
