"use client";

import { createContext, useContext, type ReactNode } from "react";

export type ReportThemeMode = "light" | "dark";

const ReportThemeContext = createContext<ReportThemeMode>("dark");

export function ReportThemeProvider({
  theme,
  children,
}: {
  theme: ReportThemeMode;
  children: ReactNode;
}) {
  return (
    <ReportThemeContext.Provider value={theme}>{children}</ReportThemeContext.Provider>
  );
}

export function useReportTheme(): ReportThemeMode {
  return useContext(ReportThemeContext);
}

export function reportSurfaceClass(theme: ReportThemeMode): string {
  return theme === "light" ? "report-surface-light" : "report-surface-dark";
}