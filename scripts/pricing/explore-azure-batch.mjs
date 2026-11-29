import fs from "node:fs";

import { loadAzureRows } from "./sources.mjs";

const base = "priceType eq 'Consumption' and (armRegionName eq 'eastus' or armRegionName eq 'Global' or armRegionName eq '' or location eq 'Zone 1')";
const queries = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));

for (const [q, re] of queries) {
  const rows = await loadAzureRows(`${base} and ${q}`);
  const rx = new RegExp(re, "i");
  const seen = new Set();
  console.log(`\n### ${q} (rows=${rows.length})`);
  for (const r of rows) {
    const line = `${r.serviceName} | ${r.productName} | ${r.skuName} | ${r.meterName} | ${r.unitOfMeasure} | ${r.retailPrice} | tier>=${r.tierMinimumUnits} | ${r.armRegionName || r.location}`;
    if (!rx.test(line) || seen.has(line)) continue;
    seen.add(line);
    console.log(line);
    if (seen.size > 18) break;
  }
}
