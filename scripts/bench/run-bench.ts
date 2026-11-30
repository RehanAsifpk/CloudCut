/**
 * Runs the full review pipeline on benchmark briefs and writes reports + a compact summary.
 * Usage: npx tsx scripts/bench/run-bench.ts [caseId...]
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";

for (const file of [".env.local", ".env"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2]!.replace(/^["']|["']$/g, "");
  }
}

process.env.SKIP_BRIEF_RELEVANCE = "1";

type Case = { id: string; description: string; budget?: number; peak?: number; availability?: string };

const CASES: Case[] = [
  {
    id: "lead-gen",
    description:
      "Build a prospect discovery and outreach system. We need 1,500 qualified leads every month using Apollo, enrichment APIs, email verification, deduplication, and outreach.",
    peak: 1,
  },
  {
    id: "ecommerce",
    description:
      "A simple e-commerce store for a small boutique: product catalogue, cart, checkout with Stripe, customer accounts and order confirmation emails. Around 2,000 monthly active users and about 300 orders per month, modest steady traffic. Product images are stored and served to browsers.",
    budget: 150,
  },
  {
    id: "data-pipeline",
    description:
      "A data pipeline that receives about 40 GB of CSV files every day from partners via upload, runs scheduled nightly batch transformations (cleaning, joins, aggregations) that take roughly 1 hour, stores curated data for 2 years and lets 10 analysts run SQL reports on it. No end-user web app.",
    availability: "99.5%",
  },
  {
    id: "data-200gb",
    description:
      "We are building a data analytics platform for reporting and business intelligence. We receive about 200 GB of data daily from various external sources (partner APIs and file drops). A daily processing pipeline must collect, clean, validate and transform the data and must complete within 4 hours. Raw data must be retained for 2 years and processed data for 1 year. Failed records are stored separately for investigation. We have 20 analysts and 5 dashboard users; during peak hours 5 to 8 analysts query concurrently. A team of 3 data engineers will operate the platform. Monthly budget is $1,500.",
    budget: 1500,
  },
  {
    id: "small-saas",
    description:
      "A small B2B SaaS web app for appointment scheduling: 300 registered users, about 30 daily active users, sign-in, a Postgres database, email reminders and a simple admin dashboard. Monthly budget $100.",
    budget: 100,
  },
];

async function main() {
  const { runReview } = await import("@/src/orchestration/run-review");
  const wanted = process.argv.slice(2);
  const outDir = path.join("scripts", "bench", "results");
  mkdirSync(outDir, { recursive: true });

  for (const c of CASES.filter((x) => wanted.length === 0 || wanted.includes(x.id))) {
    const started = Date.now();
    console.log(`\n=== ${c.id} ===`);
    const res = await runReview({
      projectDescription: c.description,
      providers: ["aws", "azure"],
      constraints: {
        monthlyBudgetUsd: c.budget,
        preferredRegions: [],
        availabilityTarget: c.availability,
        complianceRequirements: [],
        peakConcurrentUsers: c.peak,
      },
      skipClarification: true,
    });
    writeFileSync(path.join(outDir, `${c.id}.json`), JSON.stringify(res.report ?? res, null, 2));
    const r = res.report;
    if (!r) {
      console.log("status", res.status, res.error ?? res.warning ?? res.clarificationQuestions);
      process.exitCode = 1;
      continue;
    }
    console.log(`status ${res.status} in ${Math.round((Date.now() - started) / 1000)}s; winner ${r.recommendedVariantId}`);
    for (const v of r.variants) {
      console.log(
        `- ${v.architecture.id} [${v.architecture.name}] score ${v.scorecard.overall} $${v.cost.totalMonthlyExpectedUsd}/mo :: ${v.architecture.components
          .map((x) => x.serviceId.replace(/^(aws|azure)-/, ""))
          .join(", ")}`,
      );
      console.log(`    findings: ${v.findings.map((f) => `${f.severity}:${f.title}`).slice(0, 6).join(" | ")}`);
      const gaps = v.requirementsCoverage.filter((x) => x.status !== "met").map((x) => `${x.requirement}=${x.status}`);
      if (gaps.length) console.log(`    coverage gaps: ${gaps.join("; ")}`);
    }
    console.log(`revisions: ${(r.revisionLog ?? []).length} entries`);
    console.log(`rationale: ${r.recommendationRationale.slice(0, 700).replace(/\n+/g, " ")}`);
    const objectObject = JSON.stringify(r).includes("[object Object]");
    console.log(`[object Object] present: ${objectObject}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
