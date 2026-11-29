import type { Metadata } from "next";

import { HomePage } from "@/components/marketing/HomePage";

export const metadata: Metadata = {
  title: "CloudCut — AI Cloud Architecture Review Board",
  description:
    "Multi-agent AWS and Azure design advisor: live 3D campus, catalogue-backed costing, ranked recommendations.",
  openGraph: {
    title: "CloudCut — AI Cloud Architecture Review Board",
    description:
      "Describe your app. Watch agents design, price, and debate cloud architectures in real time.",
  },
};

export default function Page() {
  return <HomePage />;
}