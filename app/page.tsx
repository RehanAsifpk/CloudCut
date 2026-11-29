import type { Metadata } from "next";

import { HomePage } from "@/components/marketing/HomePage";

export const metadata: Metadata = {
  title: "CloudCut — AWS & Azure Architecture Review",
  description:
    "Multi-agent review board: requirements, variants, catalogue-backed costs, and a ranked recommendation from one project brief.",
  openGraph: {
    title: "CloudCut — AWS & Azure Architecture Review",
    description:
      "Compare cloud architectures, monthly cost bands, and review findings before you commit to AWS or Azure.",
  },
};

export default function Page() {
  return <HomePage />;
}