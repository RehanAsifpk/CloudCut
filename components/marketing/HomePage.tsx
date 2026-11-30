import Link from "next/link";

import { AgentPipelineAnimation } from "@/components/marketing/AgentPipelineAnimation";
import { ArchitectureFlowDiagram } from "@/components/marketing/ArchitectureFlowDiagram";
import { HeroHeadline } from "@/components/marketing/HeroHeadline";
import { HeroSampleOutputPreview } from "@/components/marketing/HeroSampleOutputPreview";
import { SampleArchitectureDiagram } from "@/components/marketing/SampleArchitectureDiagram";
import { SystemArchitectureDiagram } from "@/components/marketing/SystemArchitectureDiagram";
import { CostMethodology } from "@/components/report/CostMethodology";
import { DEMO_BRIEF_PRESETS } from "@/lib/marketing/demo-briefs";
import { AGENTS_ARCHITECTURE_GITHUB_URL } from "@/lib/marketing/site-links";

const OUTCOMES = [
  {
    title: "Comparable architectures",
    body: "AWS and Azure options are designed from the same requirements model, so trade-offs are visible side by side.",
  },
  {
    title: "Monthly cost bands",
    body: "The Cost Estimator calls in-repo pricing tools. Figures tie to catalogue formulas, not free-form model text.",
  },
  {
    title: "Recorded review",
    body: "Reviewers and the critic can send variants back to AWS/Azure Designers for rework, then re-cost and re-review before the report.",
  },
  {
    title: "Visible orchestration",
    body: "A 3D campus mirrors agent handoffs while the run is in progress. A simpler layout is available if WebGL is slow.",
  },
] as const;

const WHO_IT_IS_FOR = [
  "Pre-sales and delivery teams scoping a workload on AWS, Azure, or both.",
  "Architects who want a structured first pass before detailed well-architected work.",
  "Anyone comparing provider options against a stated budget and region preference.",
] as const;

const WORKFLOW = [
  {
    step: "1",
    title: "Describe the workload",
    detail:
      "One brief: users, data volumes, compliance hints, budget, and provider preference if you have one.",
  },
  {
    step: "2",
    title: "Structured requirements",
    detail:
      "Agents extract constraints and call out gaps. You can answer up to three clarifications or continue on stated assumptions.",
  },
  {
    step: "3",
    title: "Design and price",
    detail:
      "Logical architecture, provider-specific variants, catalogue costing, and specialist review passes.",
  },
  {
    step: "4",
    title: "Recommendation report",
    detail:
      "Ranked variant, rationale, risks, feasibility vs budget, and export as JSON or Markdown.",
  },
] as const;

const AGENT_GROUPS = [
  {
    name: "Discovery & design",
    roles: [
      "Requirements Analyst — brief to structured model",
      "Solution Architect — logical components and flows",
      "AWS / Azure Designers — catalogue-aligned variants",
    ],
  },
  {
    name: "Economics & quality",
    roles: [
      "Cost Estimator — pricing tool calls only",
      "Performance & Security Reviewers — workload-fit findings",
      "Optimization Critic — may route to designer rework (`design_revision`)",
    ],
  },
  {
    name: "Delivery",
    roles: [
      "Variant Generator — normalizes competing options",
      "Report Composer — executive summary and scores",
      "Orchestrator — routes work across the campus",
    ],
  },
] as const;

export function HomePage() {
  return (
    <div className="min-h-full bg-[#f4f6f9] text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200/90 bg-white/95 shadow-sm backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span
              className="flex h-9 w-9 items-center justify-center rounded-md bg-[#0b3d6d] text-sm font-bold text-white"
              aria-hidden
            >
              CC
            </span>
            <div className="leading-tight">
              <span className="block text-base font-semibold tracking-tight text-slate-900">
                CloudCut
              </span>
              <span className="hidden text-[11px] text-slate-500 sm:block">
                Cloud architecture review board
              </span>
            </div>
          </Link>
          <nav className="flex items-center gap-2 sm:gap-6">
            <a
              href="#value"
              className="hidden text-sm font-medium text-slate-600 hover:text-slate-900 sm:inline"
            >
              Value
            </a>
            <a
              href="#workflow"
              className="hidden text-sm font-medium text-slate-600 hover:text-slate-900 sm:inline"
            >
              Workflow
            </a>
            <a
              href="#methodology"
              className="hidden text-sm font-medium text-slate-600 hover:text-slate-900 sm:inline"
            >
              Pricing
            </a>
            <Link
              href="/architecture"
              className="hidden text-sm font-medium text-slate-600 hover:text-slate-900 sm:inline"
            >
              Architecture
            </Link>
            <Link
              href="/app"
              className="rounded-md bg-[#0b3d6d] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#094268]"
            >
              Open workspace
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="relative border-b border-slate-200 overflow-hidden">
          <div
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_-20%,rgba(11,61,109,0.08),transparent)]"
            aria-hidden
          />
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.35]"
            style={{
              backgroundImage:
                "radial-gradient(circle, rgb(148 163 184 / 0.35) 1px, transparent 1px)",
              backgroundSize: "24px 24px",
            }}
            aria-hidden
          />
          <div className="relative mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 sm:py-16 lg:grid-cols-12 lg:items-center lg:gap-12 lg:py-20">
            <div className="lg:col-span-7">
              <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white/90 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-[#0b3d6d] shadow-sm">
                <span
                  className="h-2 w-2 animate-pulse rounded-full bg-emerald-500 motion-reduce:animate-none"
                  aria-hidden
                />
                Agent-A-Thon 2026 · SSI
              </p>
              <div className="mt-5">
                <HeroHeadline />
              </div>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/app"
                  className="inline-flex items-center gap-2 rounded-md bg-[#0b3d6d] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#094268]"
                >
                  Start architecture review
                  <span aria-hidden className="text-white/80">
                    →
                  </span>
                </Link>
                <Link
                  href="/architecture"
                  className="rounded-md border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50"
                >
                  View agent architecture
                </Link>
                <a
                  href="#pipeline"
                  className="text-sm font-medium text-slate-600 underline-offset-4 hover:text-slate-900 hover:underline"
                >
                  Live pipeline
                </a>
              </div>
              <div className="mt-5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Try a preset brief
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {DEMO_BRIEF_PRESETS.map((preset) => (
                    <Link
                      key={preset.id}
                      href={`/app?preset=${preset.id}`}
                      className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-[#0b3d6d]/40 hover:text-[#0b3d6d]"
                    >
                      {preset.label}
                    </Link>
                  ))}
                </div>
              </div>
              <dl className="mt-10 grid grid-cols-3 gap-4 border-t border-slate-200/80 pt-8">
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Agents
                  </dt>
                  <dd className="mt-1 text-2xl font-semibold text-slate-900">11</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Clouds
                  </dt>
                  <dd className="mt-1 text-2xl font-semibold text-slate-900">2</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
                    Output
                  </dt>
                  <dd className="mt-1 text-sm font-semibold text-slate-900 sm:text-base">
                    Report + campus
                  </dd>
                </div>
              </dl>
            </div>

            <div className="lg:col-span-5">
              <HeroSampleOutputPreview />
              <p className="mt-3 max-w-md text-left text-[11px] leading-snug text-slate-500 sm:mx-auto sm:text-center sm:text-xs sm:leading-relaxed">
                Design guidance only. Not a quote, deployment runbook, or compliance
                sign-off.
              </p>
            </div>
          </div>
        </section>

        <AgentPipelineAnimation />

        <section id="value" className="border-b border-slate-200 py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-semibold text-slate-900">Why teams use it</h2>
              <p className="mt-2 text-slate-600">
                The product is the review process: structured agents, deterministic pricing
                hooks, and an auditable event trail—not a single prompt-and-pray answer.
              </p>
            </div>
            <div className="mt-10 grid gap-5 sm:grid-cols-2">
              {OUTCOMES.map((item) => (
                <article
                  key={item.title}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <h3 className="text-base font-semibold text-slate-900">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.body}</p>
                </article>
              ))}
            </div>
            <div className="mt-10 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-900">Typical users</h3>
              <ul className="mt-3 space-y-2 text-sm text-slate-600">
                {WHO_IT_IS_FOR.map((line) => (
                  <li key={line} className="flex gap-2">
                    <span className="text-slate-400">—</span>
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section
          id="system-architecture"
          className="border-b border-slate-200 py-14 sm:py-16"
        >
          <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:items-start">
            <div>
              <h2 className="text-2xl font-semibold text-slate-900">
                How CloudCut is built
              </h2>
              <p className="mt-2 text-slate-600">
                Browser, chunked API, orchestrator, eleven agents, and in-repo pricing
                catalogues. The campus reads the same event stream the handoff panel uses.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href="/architecture"
                  className="rounded-md bg-[#0b3d6d] px-4 py-2 text-sm font-semibold text-white hover:bg-[#094268]"
                >
                  Full architecture page
                </Link>
                <a
                  href={AGENTS_ARCHITECTURE_GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
                >
                  docs/agents-architecture.md
                </a>
              </div>
            </div>
            <SystemArchitectureDiagram />
          </div>
        </section>

        <section
          id="architecture"
          className="border-b border-slate-200 bg-white py-14 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-semibold text-slate-900">
              Logical design linked to catalogue services
            </h2>
            <p className="mt-2 max-w-2xl text-slate-600">
              Variants keep the same logical tiers but swap in provider-specific building
              blocks your client would actually provision.
            </p>
            <div className="mt-8">
              <SampleArchitectureDiagram />
            </div>
          </div>
        </section>

        <section id="workflow" className="border-b border-slate-200 py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-semibold text-slate-900">Review workflow</h2>
            <p className="mt-2 max-w-2xl text-slate-600">
              Each phase is a separate server step. If Review or Critic flag issues, the
              orchestrator loops to designers (`design_revision`) before the final report.
            </p>
            <div className="mt-8">
              <ArchitectureFlowDiagram />
            </div>
            <div className="mt-10 grid gap-4 md:grid-cols-2">
              {WORKFLOW.map((row) => (
                <div
                  key={row.step}
                  className="flex gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-slate-100 text-sm font-bold text-[#0b3d6d]">
                    {row.step}
                  </span>
                  <div>
                    <h3 className="font-semibold text-slate-900">{row.title}</h3>
                    <p className="mt-1 text-sm text-slate-600">{row.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="methodology" className="border-b border-slate-200 bg-white py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-semibold text-slate-900">How costs are computed</h2>
            <p className="mt-2 max-w-2xl text-slate-600">
              Numbers come from tool calls against bundled rate cards. Reviewers can still
              flag when assumptions are thin or estimates miss the stated budget.
            </p>
            <div className="mt-6">
              <CostMethodology theme="light" />
            </div>
          </div>
        </section>

        <section id="agents" className="border-b border-slate-200 py-14 sm:py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-2xl font-semibold text-slate-900">Agent roles</h2>
            <p className="mt-2 max-w-2xl text-slate-600">
              Separate prompts and schemas per role. The orchestrator moves between campus
              buildings as each step starts.
            </p>
            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {AGENT_GROUPS.map((group) => (
                <div
                  key={group.name}
                  className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <h3 className="text-sm font-semibold text-slate-900">{group.name}</h3>
                  <ul className="mt-3 space-y-2.5 text-sm text-slate-600">
                    {group.roles.map((role) => (
                      <li key={role}>{role}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-[#0b3d6d] py-14 text-white sm:py-16">
          <div className="mx-auto max-w-6xl px-4 text-center sm:px-6">
            <h2 className="text-2xl font-semibold sm:text-3xl">
              Try it with your own brief
            </h2>
            <p className="mx-auto mt-3 max-w-lg text-base text-blue-100/90">
              Open the workspace, paste a short project description, and follow the run on
              the 3D campus or the compact layout.
            </p>
            <Link
              href="/app"
              className="mt-8 inline-flex rounded-md bg-white px-6 py-3 text-sm font-semibold text-[#0b3d6d] shadow-sm transition hover:bg-slate-100"
            >
              Open workspace
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white px-4 py-8 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 text-xs text-slate-500 sm:flex-row sm:justify-between">
          <p className="font-medium text-slate-700">CloudCut · Agent-A-Thon 2026</p>
          <p>
            Indicative architecture guidance. Verify costs and compliance before production
            commitments.
          </p>
        </div>
      </footer>
    </div>
  );
}