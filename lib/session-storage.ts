import type { CloudCutEvent, FinalArchitectureReport } from "@/src/types";

const STORAGE_KEY = "cloudcut:last-session";

export type PersistedSession = {
  sessionId: string;
  events: CloudCutEvent[];
  report?: FinalArchitectureReport;
  status: string;
  savedAt: string;
};

export function saveSession(snapshot: PersistedSession): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore quota errors.
  }
}

export function loadSession(): PersistedSession | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as PersistedSession;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  if (typeof window === "undefined") {
    return;
  }
  sessionStorage.removeItem(STORAGE_KEY);
}