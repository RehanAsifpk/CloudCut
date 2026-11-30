"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

import { getDemoBriefByPresetId } from "@/lib/marketing/demo-briefs";

import type { ProjectFormValues } from "@/components/setup/ProjectForm";
import { runChunkedReview } from "@/lib/chunked-review-client";
import { toReviewRequestBody, type ReviewIntake } from "@/lib/review-intake";
import {
  ViewModeToggle,
  type WorkspaceViewMode,
} from "@/components/workspace/ViewModeToggle";
import { Campus3DWorkspace } from "@/components/workspace/Campus3DWorkspace";
import { SimpleWorkspaceLayout } from "@/components/workspace/SimpleWorkspaceLayout";
import {
  downloadReportJson,
  downloadReportMarkdown,
} from "@/lib/download-report";
import {
  openReportInNewTab,
  saveReportForNewTab,
} from "@/lib/report-tab-storage";
import {
  clearSession,
  loadSession,
  saveSession,
  type PersistedSession,
} from "@/lib/session-storage";
import type { CampusBuildingId } from "@/src/campus/buildings";
import type { CloudCutEvent, FinalArchitectureReport } from "@/src/types";

type UiPhase = "setup" | "running" | "clarification" | "results" | "error";

const VIEW_MODE_KEY = "cloudcut.workspaceView";
const noopSubscribe = () => () => {};

export function CloudCutWorkspace() {
  const searchParams = useSearchParams();
  const initialBrief = useMemo(
    () => getDemoBriefByPresetId(searchParams.get("preset")),
    [searchParams],
  );
  const [sessionId, setSessionId] = useState("");
  const [phase, setPhase] = useState<UiPhase>("setup");
  const [events, setEvents] = useState<CloudCutEvent[]>([]);
  const [report, setReport] = useState<FinalArchitectureReport | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [briefRejected, setBriefRejected] = useState(false);
  const [warning, setWarning] = useState<string | undefined>();
  const [clarificationQuestions, setClarificationQuestions] = useState<
    string[]
  >([]);
  const [lastForm, setLastForm] = useState<ProjectFormValues | undefined>();
  const [selectedAgentId, setSelectedAgentId] = useState<string | undefined>();
  const [clarificationAnswers, setClarificationAnswers] = useState<
    Record<string, string>
  >({});
  const [selectedBuildingId, setSelectedBuildingId] = useState<
    CampusBuildingId | undefined
  >();
  const [viewMode, setViewMode] = useState<WorkspaceViewMode>("3d");
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  const [restored, setRestored] = useState(false);
  const [recoverySession, setRecoverySession] = useState<PersistedSession | null>(
    null,
  );

  function applyPersistedSession(saved: PersistedSession) {
    setSessionId(saved.sessionId);
    setEvents(saved.events);
    setReport(saved.report);
    const toolCalls = saved.events.filter((e) => e.type === "tool_call").length;
    if (saved.status === "needs_clarification") {
      setPhase("clarification");
    } else if (saved.report) {
      setPhase("results");
      saveReportForNewTab(saved.sessionId, saved.report, toolCalls);
    } else if (saved.status === "failed") {
      setPhase("error");
    } else if (saved.events.length > 0) {
      setPhase("running");
    } else {
      setPhase("setup");
    }
  }

  // Hydrate view preference only — never jump straight into a previous review.
  if (hydrated && !restored) {
    setRestored(true);
    const storedView = window.sessionStorage.getItem(VIEW_MODE_KEY);
    if (storedView === "simple" || storedView === "3d") {
      setViewMode(storedView);
    }
    setSessionId(crypto.randomUUID());
    const saved = loadSession();
    if (saved && (saved.report || saved.events.length > 0)) {
      setRecoverySession(saved);
    }
  }

  useEffect(() => {
    if (restored) {
      window.sessionStorage.setItem(VIEW_MODE_KEY, viewMode);
    }
  }, [restored, viewMode]);

  const persist = useCallback(
    (
      nextEvents: CloudCutEvent[],
      nextReport: FinalArchitectureReport | undefined,
      status: string,
    ) => {
      saveSession({
        sessionId,
        events: nextEvents,
        report: nextReport,
        status,
        savedAt: new Date().toISOString(),
      });
    },
    [sessionId],
  );

  const runReview = useCallback(
    async (form: ReviewIntake, answers?: Record<string, string>) => {
      if (!sessionId) {
        return;
      }
      setPhase("running");
      setError(undefined);
      setBriefRejected(false);
      setWarning(undefined);
      setReport(undefined);
      setEvents([]);
      setLastForm(form);

      const body = toReviewRequestBody(form, sessionId, answers);
      const liveEvents: CloudCutEvent[] = [];

      try {
        const result = await runChunkedReview(body, {
          onEvent: (event) => {
            liveEvents.push(event);
            setEvents([...liveEvents]);
          },
        });

        if (result.warning) {
          setWarning(result.warning);
        }

        if (result.status === "needs_clarification") {
          setClarificationQuestions(result.clarificationQuestions ?? []);
          setPhase("clarification");
          persist(liveEvents, undefined, result.status);
          return;
        }

        if (result.status === "partial" && result.report) {
          setReport(result.report);
          setPhase("results");
          persist(liveEvents, result.report, result.status);
          saveReportForNewTab(
            sessionId,
            result.report,
            liveEvents.filter((e) => e.type === "tool_call").length,
          );
          return;
        }

        if (result.status === "rejected") {
          setBriefRejected(true);
          setError(result.error ?? "This brief is not a cloud architecture request.");
          setPhase("error");
          persist(liveEvents, undefined, result.status);
          return;
        }

        if (result.status === "failed" || result.error) {
          setBriefRejected(false);
          setError(result.error ?? "Review failed");
          setPhase("error");
          persist(liveEvents, undefined, result.status);
          return;
        }

        if (result.report) {
          setReport(result.report);
          setPhase("results");
          persist(liveEvents, result.report, result.status);
          saveReportForNewTab(
            sessionId,
            result.report,
            liveEvents.filter((e) => e.type === "tool_call").length,
          );
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Network error");
        setPhase("error");
      }
    },
    [persist, sessionId],
  );

  function handleResumePrevious() {
    if (!recoverySession) {
      return;
    }
    applyPersistedSession(recoverySession);
    setRecoverySession(null);
  }

  function handleDismissRecovery() {
    clearSession();
    setRecoverySession(null);
  }

  function handleNewReview() {
    clearSession();
    setRecoverySession(null);
    setSessionId(crypto.randomUUID());
    setPhase("setup");
    setEvents([]);
    setReport(undefined);
    setError(undefined);
    setWarning(undefined);
    setClarificationQuestions([]);
    setClarificationAnswers({});
    setSelectedAgentId(undefined);
    setSelectedBuildingId(undefined);
  }

  const summary = useMemo(() => {
    if (report) {
      return report.projectSummary;
    }
    return lastForm?.projectDescription;
  }, [lastForm, report]);

  const providersLabel = lastForm?.providers.join(" + ").toUpperCase() ?? "—";
  const budgetLabel =
    lastForm?.monthlyBudgetUsd !== undefined
      ? `$${lastForm.monthlyBudgetUsd}/mo`
      : undefined;

  const pricingToolCallCount = useMemo(
    () => events.filter((e) => e.type === "tool_call").length,
    [events],
  );

  const handleOpenReportTab = useCallback(() => {
    if (!report || !sessionId) {
      return;
    }
    saveReportForNewTab(sessionId, report, pricingToolCallCount);
    openReportInNewTab(sessionId);
  }, [report, sessionId, pricingToolCallCount]);

  const sharedProps = {
    events,
    phase,
    report,
    error,
    briefRejected,
    warning,
    summary,
    providersLabel,
    budgetLabel,
    clarificationQuestions,
    clarificationAnswers,
    onClarificationAnswers: setClarificationAnswers,
    selectedAgentId,
    selectedBuildingId,
    onSelectAgent: setSelectedAgentId,
    onSelectBuilding: setSelectedBuildingId,
    onSubmit: (values: ProjectFormValues) => {
      void runReview(values);
    },
    onClarificationSubmit: () => {
      if (lastForm) {
        void runReview(lastForm, clarificationAnswers);
      }
    },
    onClarificationSkip: () => {
      if (lastForm) {
        void runReview({ ...lastForm, skipClarification: true });
      }
    },
    onDownloadJson: () => {
      if (report) {
        downloadReportJson(report, sessionId);
      }
    },
    onDownloadMarkdown: () => {
      if (report) {
        downloadReportMarkdown(report, sessionId);
      }
    },
    pricingToolCallCount,
    onOpenReportTab: handleOpenReportTab,
    initialBrief,
  };

  const isFullscreen3d = viewMode === "3d";

  return (
    <div
      className={`workspace-chrome flex h-dvh flex-col overflow-hidden bg-slate-50 text-slate-900`}
    >
      <header className="shrink-0 border-b border-slate-200 bg-white px-4 py-3 shadow-sm sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              href="/"
              className="text-lg font-semibold tracking-tight text-teal-900 hover:text-teal-700"
            >
              CloudCut
            </Link>
            <p className="text-xs text-slate-500">
              <Link href="/" className="hover:text-slate-700">
                Home
              </Link>
              {" · "}
              Session {sessionId ? sessionId.slice(0, 8) : "…"} · {phase}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {phase === "results" && report ? (
              <button
                type="button"
                onClick={handleOpenReportTab}
                className="rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-800"
              >
                Open full report
              </button>
            ) : null}
            <ViewModeToggle mode={viewMode} onChange={setViewMode} />
            <button
              type="button"
              onClick={handleNewReview}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 hover:bg-slate-50"
            >
              New review
            </button>
          </div>
        </div>
      </header>

      {phase === "setup" && recoverySession ? (
        <div className="shrink-0 border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-950 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>
              A previous workspace session is saved in this tab
              {recoverySession.report ? " (completed review)" : ""}. Start fresh or
              open it again.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleResumePrevious}
                className="rounded-md bg-amber-800 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-900"
              >
                Resume previous
              </button>
              <button
                type="button"
                onClick={handleDismissRecovery}
                className="rounded-md border border-amber-300 bg-white px-3 py-1 text-xs font-medium text-amber-950 hover:bg-amber-100"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {isFullscreen3d ? (
        <Campus3DWorkspace
          events={events}
          phase={phase}
          error={error}
          briefRejected={briefRejected}
          warning={warning}
          clarificationQuestions={clarificationQuestions}
          clarificationAnswers={clarificationAnswers}
          onClarificationAnswers={setClarificationAnswers}
          selectedAgentId={selectedAgentId}
          selectedBuildingId={selectedBuildingId}
          onSelectAgent={setSelectedAgentId}
          onSelectBuilding={setSelectedBuildingId}
          onSubmitIntake={(values) => void runReview(values)}
          onClarificationSubmit={sharedProps.onClarificationSubmit}
          onClarificationSkip={sharedProps.onClarificationSkip}
          pricingToolCallCount={pricingToolCallCount}
          onOpenReport={report ? handleOpenReportTab : undefined}
          initialBrief={initialBrief}
        />
      ) : (
        <SimpleWorkspaceLayout {...sharedProps} />
      )}
    </div>
  );
}