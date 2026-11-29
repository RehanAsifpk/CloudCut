// Prints a compact table of generated meters/SKUs for review: node scripts/pricing/summarize.mjs
import fs from "node:fs";

for (const p of ["aws", "azure"]) {
  const data = JSON.parse(fs.readFileSync(`src/data/pricing/${p}.json`, "utf8"));
  for (const s of data.services) {
    const parts = s.meters.map((m) => {
      if (m.skuPriced) return `${m.key}=SKU`;
      const t = m.tiers.map((x) => `${x.fromUnits > 0 ? `>=${x.fromUnits}:` : ""}${x.unitPriceUsd}`).join(",");
      return `${m.key}[${m.dimension}] ${t}/${m.unit}${m.freeUnits ? ` free${m.freeUnits}` : ""}`;
    });
    const skus = (s.skus ?? []).map((k) => `${k.name}=$${k.hourlyUsd}`).join(" ");
    console.log(`${s.id}: ${parts.join(" | ")}${skus ? ` || ${skus}` : ""}`);
  }
}
