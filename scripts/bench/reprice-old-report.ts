/** Re-prices the variants of an old report JSON with the current pricing engine. */
import { readFileSync } from "node:fs";

import { estimateVariantCost } from "@/src/pricing/estimate-for-variant";
import type { ArchitectureVariant, RequirementsModel } from "@/src/types";

const file = process.argv[2] ?? "../cloudcut-report-838cc8ce.json";
const report = JSON.parse(readFileSync(file, "utf8")) as {
  requirements: RequirementsModel;
  variants: Array<{ architecture: ArchitectureVariant; cost: { totalMonthlyExpectedUsd?: number; components: Array<{ serviceName: string; monthlyExpectedUsd?: number }> } }>;
};

for (const v of report.variants) {
  const now = estimateVariantCost(v.architecture, report.requirements);
  console.log(`${v.architecture.id}: old $${v.cost.totalMonthlyExpectedUsd} -> new $${now.totalMonthlyExpectedUsd}`);
  for (const line of now.components) {
    const old = v.cost.components.find((c) => c.serviceName === line.serviceName)?.monthlyExpectedUsd;
    console.log(`   ${line.serviceName}: old $${old ?? "?"} -> new $${line.monthlyExpectedUsd} | ${line.formulaDescription.slice(0, 160)}`);
  }
}
