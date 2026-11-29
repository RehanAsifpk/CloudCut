"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useSyncExternalStore } from "react";

import { ReportView } from "@/components/report/ReportView";
import {
  downloadReportJson,
  downloadReportMarkdown,
} from "@/lib/download-report";
import {
  loadReportForTab,
  type ReportTabPayload,
} from "@/lib/report-tab-storage";

const noopSubscribe = () => () => {};

function ReportPageContent() {
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("session") ?? "";
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const payload = useMemo<ReportTabPayload | null | undefined>(() => {
    if (!hydrated) {
      return undefined;
    }
    return sessionId ? loadReportForTab(sessionId) : null;
  }, [hydrated, sessionId]);

  if (payload === undefined) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-16 sm:px-8">
        <p className="text-sm text-slate-600">Loading report…</p>
      </div>
    );
  }

  if (!sessionId || !payload?.report) {
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-xl font-semibold text-slate-900">Report not found</h1>
        <p className="mt-2 text-sm text-slate-600">
          Open the report from the workspace after a review completes, or run a new
          session from the campus tab.
        </p>
      </div>
    );
  }

  const generatedLabel =
    typeof window !== "undefined"
      ? new Date(payload.savedAt).toLocaleString()
      : payload.savedAt;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-8">
      <header className="mb-6 border-b border-slate-200 pb-4">
        <h1 className="text-2xl font-semibold text-slate-900">
          Architecture report
        </h1>
        <p className="mt-1 text-sm text-slate-600" suppressHydrationWarning>
          Session {sessionId.slice(0, 8)} · generated {generatedLabel}
        </p>
      </header>
      <ReportView
        report={payload.report}
        pricingToolCallCount={payload.pricingToolCallCount}
        onDownloadJson={() => downloadReportJson(payload.report, sessionId)}
        onDownloadMarkdown={() => downloadReportMarkdown(payload.report, sessionId)}
        theme="light"
      />
    </div>
  );
}

export default function ReportTabPage() {
  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900">
      <Suspense
        fallback={
          <p className="px-8 py-16 text-sm text-slate-600">Loading report…</p>
        }
      >
        <ReportPageContent />
      </Suspense>
    </div>
  );
}