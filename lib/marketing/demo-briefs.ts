export type DemoBriefPreset = {
  id: string;
  label: string;
  description: string;
};

export const DEMO_BRIEF_PRESETS: DemoBriefPreset[] = [
  {
    id: "jobs",
    label: "Job queue API · $400/mo",
    description:
      "Background job platform: HTTP API accepts work items, workers process them with a queue and relational database. About 5,000 job runs per month, US region, budget around $400/month. Compare AWS and Azure.",
  },
  {
    id: "saas",
    label: "B2B SaaS · 10k MAU",
    description:
      "Multi-tenant B2B SaaS: web app and REST API, Postgres, object storage for uploads, email notifications, auth with SSO. About 10,000 MAU, peak 200 concurrent users, $500/month budget, US regions, compare AWS and Azure.",
  },
  {
    id: "etl",
    label: "Daily ETL · 40 GB/day",
    description:
      "A data pipeline that receives about 40 GB of CSV files every day from partners, runs nightly batch transformations, stores curated data for 2 years, and lets 10 analysts run SQL reports. Monthly budget $1,500. Compare AWS and Azure.",
  },
];

export function getDemoBriefByPresetId(id: string | null): string | undefined {
  if (!id) {
    return undefined;
  }
  return DEMO_BRIEF_PRESETS.find((p) => p.id === id)?.description;
}