"use client";

import { useMemo } from "react";

import type { AvatarState } from "@/src/campus/derive-avatar-states";
import type { CloudCutEvent } from "@/src/types";

type Props = {
  events: CloudCutEvent[];
  avatars: Record<string, AvatarState>;
  sessionSettled?: boolean;
};

export function CampusHud({ events, avatars, sessionSettled }: Props) {
  const stats = useMemo(() => {
    const list = Object.values(avatars);
    return {
      online: list.filter((a) => a.status !== "idle").length,
      working: list.filter(
        (a) => a.status === "working" || a.status === "walking",
      ).length,
      events: events.length,
      tools: events.filter((e) => e.type === "tool_call").length,
    };
  }, [avatars, events]);

  const time = useMemo(() => {
    const d = new Date();
    return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
  }, []);

  return (
    <div className="campus-overlay pointer-events-none absolute inset-x-0 top-0 z-10 flex flex-col gap-1">
      <div className="flex h-[3.25rem] items-center justify-between gap-2 px-3 sm:px-4">
        <div className="flex max-w-[min(100%,22rem)] items-center gap-2 rounded-xl border border-white/25 bg-slate-950/92 px-2.5 py-1.5 text-[11px] text-white shadow-lg backdrop-blur-md sm:gap-2.5 sm:px-3">
          <span className="font-semibold text-white">Campus</span>
          <span className="h-3 w-px bg-white/30" />
          {sessionSettled ? (
            <span className="font-medium text-white/95">
              Review complete · {stats.events} events
              {stats.tools > 0 ? ` · ${stats.tools} pricing tools` : ""}
            </span>
          ) : (
            <>
              <span className="font-medium text-emerald-300">● {stats.online} active</span>
              <span className="hidden text-white/90 sm:inline">
                {stats.working} working
              </span>
              {stats.tools > 0 ? (
                <span className="hidden font-medium text-emerald-200 sm:inline">
                  · {stats.tools} tools
                </span>
              ) : null}
            </>
          )}
        </div>
        <div className="rounded-xl border border-white/25 bg-slate-950/92 px-2.5 py-1.5 text-[11px] font-medium tabular-nums text-white shadow-lg backdrop-blur-md">
          {time}
        </div>
      </div>
    </div>
  );
}