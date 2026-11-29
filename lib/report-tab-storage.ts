import type { FinalArchitectureReport } from "@/src/types";

const PREFIX = "cloudcut:report:";

export type ReportTabPayload = {
  report: FinalArchitectureReport;
  pricingToolCallCount?: number;
  savedAt: string;
};

export function saveReportForNewTab(
  sessionId: string,
  report: FinalArchitectureReport,
  pricingToolCallCount?: number,
): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    const payload: ReportTabPayload = {
      report,
      pricingToolCallCount,
      savedAt: new Date().toISOString(),
    };
    localStorage.setItem(`${PREFIX}${sessionId}`, JSON.stringify(payload));
  } catch {
    // quota
  }
}

export function loadReportForTab(sessionId: string): ReportTabPayload | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = localStorage.getItem(`${PREFIX}${sessionId}`);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as ReportTabPayload;
  } catch {
    return null;
  }
}

export function openReportInNewTab(sessionId: string): void {
  if (typeof window === "undefined") {
    return;
  }
  const url = `${window.location.origin}/app/report?session=${encodeURIComponent(sessionId)}`;
  window.open(url, "_blank", "noopener,noreferrer");
}