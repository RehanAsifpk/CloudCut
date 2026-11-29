import type { Metadata } from "next";
import Link from "next/link";

import { AgentPipelineAnimation } from "@/components/marketing/AgentPipelineAnimation";
import { ArchitectureFlowDiagram } from "@/components/marketing/ArchitectureFlowDiagram";
import { SystemArchitectureDiagram } from "@/components/marketing/SystemArchitectureDiagram";
import { AGENTS_ARCHITECTURE_GITHUB_URL } from "@/lib/marketing/site-links";

export const metadata: Metadata = {
  title: "Agents & architecture — CloudCut",
  description:
    "How CloudCut orchestrates eleven agents, chunked API steps, LiteLLM, and catalogue pricing.",
};

const STEPS = [
  ["requirements", "Requirements Analyst", "Structured model from the brief"],
  ["logical", "Solution Architect", "Provider-neutral logical design"],
  ["design_provider", "AWS / Azure Designers", "Catalogue-aligned variants"],
  ["finalize_variants", "Variant Generator", "Deduped variant set"],
  ["cost", "Cost Estimator", "Pricing tool calls per variant"],
  ["reviews", "Review board", "Performance, security, reliability lenses"],
  ["critic", "Optimization Critic", "Challenge; may trigger designer rework"],
  ["design_revision", "AWS / Azure Designers", "Rework targeted variants from findings"],
  ["revision_round", "Catalogue patch engine", "Queue/DLQ/secrets/monitoring tweaks"],
  ["compose", "Report Composer", "Scores and recommendation"],
] as const;

export default function ArchitecturePage() {
  return (
    <div className="min-h-full bg-[#f4f6f9] text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link href="/" className="text-sm font-semibold text-[#0b3d6d] hover:underline">
            ← CloudCut home
          </Link>
          <a
            href={AGENTS_ARCHITECTURE_GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            View on GitHub
          </a>
        </div>
      </header>

      <AgentPipelineAnimation />

      <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-12">
        <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
          Agents & system architecture
        </h1>
        <p className="mt-3 max-w-3xl text-slate-600">
          CloudCut runs a fixed pipeline of LLM-backed agents behind a chunked orchestrator. The
          browser holds workflow state; each step is a separate API call. Events from the
          orchestrator drive the 3D campus.
        </p>

        <section className="mt-10">
          <h2 className="text-xl font-semibold text-slate-900">Review pipeline (agents)</h2>
          <p className="mt-2 text-sm text-slate-600">
            Same sequence as the animated strip above; orchestrator visits each campus building
            when a step starts.
          </p>
          <div className="mt-6">
            <ArchitectureFlowDiagram />
          </div>
        </section>

        <section className="mt-12">
          <h2 className="text-xl font-semibold text-slate-900">System layers</h2>
          <p className="mt-2 text-sm text-slate-600">
            How the workspace, API, agents, and pricing catalogues connect.
          </p>
          <div className="mt-6 max-w-xl">
            <SystemArchitectureDiagram />
          </div>
        </section>

        <section className="mt-12 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-xl font-semibold text-slate-900">Orchestration steps</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
                  <th className="pb-2 pr-4 font-semibold">Step</th>
                  <th className="pb-2 pr-4 font-semibold">Agents</th>
                  <th className="pb-2 font-semibold">Outcome</th>
                </tr>
              </thead>
              <tbody className="text-slate-700">
                {STEPS.map(([id, agents, outcome]) => (
                  <tr key={id} className="border-b border-slate-100">
                    <td className="py-2.5 pr-4 font-mono text-xs text-[#0b3d6d]">{id}</td>
                    <td className="py-2.5 pr-4">{agents}</td>
                    <td className="py-2.5 text-slate-600">{outcome}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-12 rounded-xl border border-slate-200 bg-slate-50 p-6">
          <h2 className="text-lg font-semibold text-slate-900">Source document</h2>
          <p className="mt-2 text-sm text-slate-600">
            The canonical write-up (with Mermaid diagrams) lives at{" "}
            <code className="rounded bg-white px-1.5 py-0.5 text-xs">docs/agents-architecture.md</code>{" "}
            in the repository.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <a
              href={AGENTS_ARCHITECTURE_GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-md bg-[#0b3d6d] px-4 py-2 text-sm font-semibold text-white hover:bg-[#094268]"
            >
              Open architecture.md on GitHub
            </a>
            <Link
              href="/app"
              className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-white"
            >
              Run a live review
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}