import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Workspace — CloudCut",
  description:
    "Run a multi-agent AWS and Azure architecture review with live campus streaming.",
};

export default function WorkspaceLayout({ children }: LayoutProps<"/app">) {
  return children;
}