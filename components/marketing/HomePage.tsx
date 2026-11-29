import Link from "next/link";

import { ArchitectureFlowDiagram } from "@/components/marketing/ArchitectureFlowDiagram";
import { SampleArchitectureDiagram } from "@/components/marketing/SampleArchitectureDiagram";
import { CostMethodology } from "@/components/report/CostMethodology";
import { AGENT_NAMES } from "@/src/orchestration/agents-metadata";

const VALUE_PROPS = [
  {
    title: "Multi-agent review board",
    body: "Requirements, logical design, provider variants, cost, performance, security, and a devil’s advocate — not one monolithic chat reply.",
  },
  {
    title: "Live 3D agent campus",
    body: "Watch orchestrator handoffs and pricing tool calls stream in real time as NDJSON events. 2D fallback if WebGL is unavailable.",
  },
  {
    title: "Catalogue-backed costs",
    body: "The Cost agent calls pricing tools — no invented dollar amounts. Indicative ranges with formulas you can audit.",
  },
  {
    title: "AWS, Azure, or both",
    body: "Compare balanced strategies side by side with differentiated scorecards and a reasoned winner — never “cheapest wins.”",
  },
] as const;

const STEPS = [
  "Paste a raw brief in plain English (budget, regions, and AWS/Azure preferences can live in the same paragraph).",
  "Agents extract requirements and ask up to three clarifications — or proceed on assumptions.",
  "Provider designers map logical components to real catalogue services.",
  "Reviewers flag risks; the critic challenges weak choices; composer ranks variants.",
  "Download JSON/Markdown with service mappings, costs, and an implementation roadmap.",
] as const;

const AGENT_ROSTER = Object.entries(AGENT_NAMES);

export function HomePage() {
  return (
    <div className="min-h-full bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-600 text-sm font-bold text-white">
              CC
            </span>
            <span className="text-lg font-semibold tracking-tight">CloudCut</span>
          </Link>
          <nav className="flex items-center gap-2 sm:gap-4">
            <a
              href="#how-it-works"
              className="hidden text-sm text-slate-400 hover:text-slate-200 sm:inline"
            >
              How it works
            </a>
            <a
              href="#agents"
              className="hidden text-sm text-slate-400 hover:text-slate-200 sm:inline"
            >
              Agents
            </a>
            <Link
              href="/app"
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white shadow-lg shadow-sky-900/40 transition hover:bg-sky-500"
            >
              Try CloudCut
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden border-b border-slate-800">
          <div
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_#0ea5e920,_transparent_55%),radial-gradient(ellipse_at_bottom_right,_#6366f115,_transparent_50%)]"
            aria-hidden
          />
          <div className="relative mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 sm:pb-20 sm:pt-20">
            <p className="inline-flex rounded-full border border-sky-800/60 bg-sky-950/40 px-3 py-1 text-xs font-medium text-sky-300">
              SSI Agent-A-Thon 2026 · Design-time cloud architecture advisor
            </p>
            <h1 className="mt-6 max-w-3xl text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-6xl">
              Your AI architecture review board — before you deploy to AWS or
              Azure.
            </h1>
            <p className="mt-5 max-w-2xl text-lg text-slate-300 sm:text-xl">
              Founders and small teams describe a product in plain English. CloudCut’s
              agent team designs options, prices them from a catalogue, debates
              trade-offs, and delivers a ranked recommendation with a live campus you
              can show judges in one glance.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link
                href="/app"
                className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-6 py-3.5 text-base font-semibold text-white shadow-xl shadow-sky-900/50 transition hover:bg-sky-500"
              >
                Start a free architecture review
                <span aria-hidden>→</span>
              </Link>
              <p className="text-sm text-slate-500">
                No cloud account required · Runs on Vercel · chunked agent workflow
              </p>
            </div>

            <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {VALUE_PROPS.map((item) => (
                <article
                  key={item.title}
                  className="rounded-xl border border-slate-800 bg-slate-900/40 p-4 backdrop-blur-sm"
                >
                  <h2 className="text-sm font-semibold text-sky-200">
                    {item.title}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">
                    {item.body}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section
          id="architecture"
          className="border-b border-slate-800 py-14 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-semibold text-white sm:text-3xl">
              Logical → cloud mapping
            </h2>
            <p className="mt-2 max-w-2xl text-slate-400">
              Every review connects user-facing tiers to named AWS or Azure
              services — not generic &quot;balanced&quot; labels.
            </p>
            <div className="mt-8">
              <SampleArchitectureDiagram />
            </div>
          </div>
        </section>

        <section className="border-b border-slate-800 py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-semibold text-white sm:text-3xl">
              End-to-end pipeline
            </h2>
            <p className="mt-2 max-w-2xl text-slate-400">
              Not a single LLM answer — a bounded orchestration you can trace step
              by step.
            </p>
            <div className="mt-8">
              <ArchitectureFlowDiagram />
            </div>
          </div>
        </section>

        <section id="how-it-works" className="border-b border-slate-800 py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-semibold text-white">How it works</h2>
            <ol className="mt-8 space-y-4">
              {STEPS.map((step, i) => (
                <li
                  key={step}
                  className="flex gap-4 rounded-xl border border-slate-800/80 bg-slate-900/30 px-4 py-3 sm:px-5"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-800 text-sm font-semibold text-sky-400">
                    {i + 1}
                  </span>
                  <p className="text-sm text-slate-300 sm:text-base">{step}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section
          id="pricing"
          className="border-b border-slate-800 py-14 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-semibold text-white">Pricing you can audit</h2>
            <p className="mt-2 text-slate-400">
              Indicative — but grounded in catalogue tools, not hallucinated
              invoices.
            </p>
            <div className="mt-6">
              <CostMethodology />
            </div>
          </div>
        </section>

        <section id="agents" className="border-b border-slate-800 py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-semibold text-white">Meet the agents</h2>
            <p className="mt-2 text-slate-400">
              Each role has a building on the campus — handoffs and tool calls appear
              in the live communication strip.
            </p>
            <ul className="mt-8 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {AGENT_ROSTER.map(([id, name]) => (
                <li
                  key={id}
                  className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-2.5"
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  <div>
                    <p className="text-sm font-medium text-slate-100">{name}</p>
                    <p className="font-mono text-[10px] text-slate-500">{id}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 text-center sm:px-6">
            <h2 className="text-2xl font-semibold text-white sm:text-3xl">
              Ready to compare cloud options with evidence?
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-slate-400">
              Open the workspace, run a review, and watch your board deliberate in real
              time.
            </p>
            <Link
              href="/app"
              className="mt-8 inline-flex rounded-xl bg-sky-600 px-8 py-3.5 text-base font-semibold text-white transition hover:bg-sky-500"
            >
              Enter workspace (3D campus default)
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800 bg-slate-950 px-4 py-8 sm:px-6">
        <div className="mx-auto max-w-6xl text-xs leading-relaxed text-slate-500">
          <p className="font-medium text-slate-400">CloudCut</p>
          <p className="mt-2">
            Design-time guidance only — not deployment, live billing, or compliance
            certification. Pricing is indicative from bundled catalogues.
          </p>
        </div>
      </footer>
    </div>
  );
}