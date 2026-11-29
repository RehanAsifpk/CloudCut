// Usage:
//   node scripts/pricing/explore.mjs aws <OfferCode> <region> [regex]
//   node scripts/pricing/explore.mjs azure "<odata filter>" [regex]
import { loadAwsOnDemandRows, loadAzureRows } from "./sources.mjs";

const [, , kind, a, b, c] = process.argv;

if (kind === "aws") {
  const rows = await loadAwsOnDemandRows(a, b);
  const re = c ? new RegExp(c, "i") : null;
  const seen = new Set();
  for (const r of rows) {
    const text = `${r.usageType ?? ""} | ${r.PriceDescription ?? ""} | ${r["Product Family"] ?? ""} | ${r["Instance Type"] ?? ""}`;
    if (re && !re.test(text)) continue;
    const line = `${r.usageType} | ${r["Product Family"]} | ${r.Unit} | ${r.PricePerUnit} | ${r.StartingRange}-${r.EndingRange} | ${r.PriceDescription}`;
    if (seen.has(line)) continue;
    seen.add(line);
    console.log(line);
    if (seen.size > 30) break;
  }
  console.log(`rows=${rows.length}`);
} else {
  const rows = await loadAzureRows(a);
  const re = b ? new RegExp(b, "i") : null;
  const seen = new Set();
  for (const r of rows) {
    const text = `${r.productName} | ${r.skuName} | ${r.meterName} | ${r.location} | ${r.armRegionName}`;
    if (re && !re.test(text)) continue;
    const line = `${r.productName} | ${r.skuName} | ${r.meterName} | ${r.unitOfMeasure} | ${r.retailPrice} | tier>=${r.tierMinimumUnits} | loc=${r.location}/${r.armRegionName}`;
    if (seen.has(line)) continue;
    seen.add(line);
    console.log(line);
  }
  console.log(`rows=${rows.length}`);
}
