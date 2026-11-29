import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Report — CloudCut",
  description: "Architecture review report",
};

export default function ReportTabLayout({ children }: { children: React.ReactNode }) {
  return children;
}