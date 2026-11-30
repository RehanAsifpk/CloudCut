"use client";

import dynamic from "next/dynamic";
import { Suspense } from "react";

const CloudCutWorkspace = dynamic(
  () =>
    import("@/components/CloudCutWorkspace").then(
      (mod) => mod.CloudCutWorkspace,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-dvh w-full items-center justify-center bg-slate-950 text-sm text-slate-400">
        Loading CloudCut workspace…
      </div>
    ),
  },
);

export default function WorkspacePage() {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh w-full items-center justify-center bg-slate-50 text-sm text-slate-600">
          Loading workspace…
        </div>
      }
    >
      <CloudCutWorkspace />
    </Suspense>
  );
}