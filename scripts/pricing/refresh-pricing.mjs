// Regenerates src/data/pricing/{aws,azure}.json from the official public price lists.
//   node scripts/pricing/refresh-pricing.mjs
// Fails loudly when a spec matches no row (or ambiguous rows) so prices are never guessed.
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { loadAwsOnDemandRows, loadAzureRows } from "./sources.mjs";
import { AWS_PRICING_SPECS, AZURE_PRICING_SPECS } from "./specs.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "..", "..");
const CACHE_DIR = path.join(ROOT, "scripts", "pricing", ".cache");
const OUT_DIR = path.join(ROOT, "src", "data", "pricing");
const snapshotDate = new Date().toISOString().slice(0, 10);

const errors = [];

// ---------- AWS ----------

/** Scans the cached OnDemand rows for an offer, keeping only rows whose usageType is wanted. */
async function awsRowsByUsageType(offer, region, usageTypes) {
  await loadAwsOnDemandRows(offer, region).catch(() => null);
  const file = path.join(CACHE_DIR, `aws-${offer}-${region}.jsonl`);
  const wanted = new Set(usageTypes);
  const out = new Map();
  const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of rl) {
    const m = line.match(/"usageType":"([^"]+)"/);
    if (!m || !wanted.has(m[1])) continue;
    const row = JSON.parse(line);
    if (!out.has(row.usageType)) out.set(row.usageType, []);
    out.get(row.usageType).push(row);
  }
  return out;
}

function matchesWhere(row, where = {}) {
  return Object.entries(where).every(([k, v]) => (v instanceof RegExp ? v.test(row[k] ?? "") : row[k] === v));
}

function awsTiers(rows, label) {
  const byStart = new Map();
  for (const r of rows) {
    const from = Number(r.StartingRange ?? 0);
    const price = Number(r.PricePerUnit);
    if (!byStart.has(from)) byStart.set(from, new Set());
    byStart.get(from).add(price);
  }
  const tiers = [];
  for (const [from, prices] of [...byStart.entries()].sort((a, b) => a[0] - b[0])) {
    if (prices.size > 1) {
      errors.push(`${label}: ambiguous prices at range ${from}: ${[...prices].join(", ")}`);
    }
    tiers.push({ from, price: [...prices][0] });
  }
  return tiers;
}

// ---------- Azure ----------

function azureTiers(rows, label) {
  const byStart = new Map();
  for (const r of rows) {
    const from = Number(r.tierMinimumUnits ?? 0);
    if (!byStart.has(from)) byStart.set(from, new Set());
    byStart.get(from).add(Number(r.retailPrice));
  }
  const tiers = [];
  for (const [from, prices] of [...byStart.entries()].sort((a, b) => a[0] - b[0])) {
    if (prices.size > 1) {
      errors.push(`${label}: ambiguous prices at tier ${from}: ${[...prices].join(", ")}`);
    }
    tiers.push({ from, price: [...prices][0] });
  }
  return tiers;
}

async function azureMatch(src, label) {
  const rows = (await loadAzureRows(src.filter)).filter((r) => {
    if (src.meter && r.meterName !== src.meter) return false;
    if (src.sku && r.skuName !== src.sku) return false;
    if (src.product && r.productName !== src.product) return false;
    if (src.unitOfMeasure && r.unitOfMeasure !== src.unitOfMeasure) return false;
    if (src.exclude) {
      for (const [k, re] of Object.entries(src.exclude)) {
        if (re.test(r[k] ?? "")) return false;
      }
    }
    return r.type === "Consumption" || r.priceType === "Consumption" || !r.type;
  });
  if (rows.length === 0) {
    const all = await loadAzureRows(src.filter);
    const hint = [...new Set(all.map((r) => `${r.productName} | ${r.skuName} | ${r.meterName} | ${r.unitOfMeasure}`))].slice(0, 25);
    errors.push(`${label}: no Azure rows matched. Candidates:\n    ${hint.join("\n    ")}`);
  }
  return rows;
}

/** Base units per source price unit for monthly-billed resources, derived from Azure's unitOfMeasure. */
function monthlyFactor(unitOfMeasure) {
  if (/hour/i.test(unitOfMeasure)) return 730;
  if (/day/i.test(unitOfMeasure)) return 730 / 24;
  return 1;
}

// ---------- shared ----------

function toMeter(spec, tiers, sourceUnitQuantity, sourceUnit) {
  const scale = spec.unitQuantity / sourceUnitQuantity;
  return {
    key: spec.key,
    label: spec.label,
    dimension: spec.dimension,
    unit: spec.unit,
    unitQuantity: spec.unitQuantity,
    tiers: tiers.map((t) => ({
      fromUnits: round(t.from / scale),
      unitPriceUsd: round(t.price * scale),
    })),
    ...(spec.freeQuantity ? { freeUnits: spec.freeQuantity, freeNote: spec.freeNote } : {}),
    source: sourceUnit,
  };
}

function round(n) {
  return Number(Number(n).toPrecision(8));
}

async function buildAws() {
  const byOffer = new Map();
  const add = (src) => {
    const key = `${src.offer}|${src.region}`;
    if (!byOffer.has(key)) byOffer.set(key, new Set());
    byOffer.get(key).add(src.usageType);
    if (src.freeUsageType) byOffer.get(key).add(src.freeUsageType);
  };
  for (const s of AWS_PRICING_SPECS) {
    for (const m of s.meters) if (m.aws) add(m.aws);
    for (const k of s.skus ?? []) add(k.aws);
  }
  const rowsByOffer = new Map();
  for (const [key, uts] of byOffer) {
    const [offer, region] = key.split("|");
    process.stdout.write(`AWS ${offer}/${region} ... `);
    rowsByOffer.set(key, await awsRowsByUsageType(offer, region, [...uts]));
    console.log("ok");
  }
  const find = (src, label) => {
    const map = rowsByOffer.get(`${src.offer}|${src.region}`);
    const rows = (map.get(src.usageType) ?? []).filter((r) => matchesWhere(r, src.where));
    if (rows.length === 0) errors.push(`${label}: no AWS rows for ${src.offer}/${src.usageType} ${JSON.stringify(src.where ?? {})}`);
    return rows;
  };

  return AWS_PRICING_SPECS.map((s) => {
    const meters = s.meters.map((m) => {
      if (m.sku) return { key: m.key, label: m.label, dimension: m.dimension, unit: m.unit, unitQuantity: 1, skuPriced: true };
      const label = `${s.id}.${m.key}`;
      const rows = find(m.aws, label);
      let tiers = awsTiers(rows, label);
      if (m.aws.freeUsageType) {
        const free = find({ ...m.aws, usageType: m.aws.freeUsageType, where: undefined }, `${label} (free tier)`);
        const freeEnd = Math.max(0, ...free.map((r) => Number(r.EndingRange)).filter(Number.isFinite));
        if (freeEnd > 0 && tiers.length > 0 && tiers[0].from === 0) {
          tiers = [{ from: 0, price: 0 }, ...tiers.map((t, i) => ({ ...t, from: i === 0 ? freeEnd : Math.max(t.from, freeEnd) }))];
        }
      }
      const sourceUnit = rows[0] ? `${rows[0].usageType} (${rows[0].Unit})` : "missing";
      return toMeter(m, tiers, m.aws.sourceUnitQuantity ?? 1, sourceUnit);
    });
    const skus = (s.skus ?? []).map((k) => {
      const rows = find(k.aws, `${s.id}.sku.${k.name}`);
      const prices = [...new Set(rows.map((r) => Number(r.PricePerUnit)))];
      if (prices.length > 1) errors.push(`${s.id}.sku.${k.name}: ambiguous ${prices.join(", ")}`);
      return { name: k.name, vcpu: k.vcpu, memoryGb: k.memoryGb, hourlyUsd: round(prices[0] ?? 0) };
    });
    return finish(s, "aws", meters, skus);
  });
}

async function buildAzure() {
  const out = [];
  for (const s of AZURE_PRICING_SPECS) {
    process.stdout.write(`Azure ${s.id} ... `);
    const meters = [];
    for (const m of s.meters) {
      if (m.sku) {
        meters.push({ key: m.key, label: m.label, dimension: m.dimension, unit: m.unit, unitQuantity: 1, skuPriced: true });
        continue;
      }
      const label = `${s.id}.${m.key}`;
      const rows = await azureMatch(m.azure, label);
      const tiers = azureTiers(rows, label);
      const uom = rows[0]?.unitOfMeasure ?? "";
      const srcQty = m.dimension === "monthlyUnits" ? 1 / monthlyFactor(uom) : m.azure.sourceUnitQuantity ?? unitOfMeasureQuantity(uom);
      meters.push(toMeter(m, tiers, srcQty, rows[0] ? `${rows[0].productName} / ${rows[0].meterName} (${uom})` : "missing"));
    }
    const skus = [];
    for (const k of s.skus ?? []) {
      const rows = await azureMatch({ ...k.azure }, `${s.id}.sku.${k.name}`);
      const hourly = rows.filter((r) => /hour/i.test(r.unitOfMeasure));
      const prices = [...new Set(hourly.map((r) => Number(r.retailPrice)))];
      if (prices.length > 1) errors.push(`${s.id}.sku.${k.name}: ambiguous ${prices.join(", ")} (${hourly.map((r) => `${r.productName}/${r.skuName}/${r.meterName}`).join("; ")})`);
      if (prices.length === 0 && rows.length > 0) errors.push(`${s.id}.sku.${k.name}: no hourly rows (${rows[0].unitOfMeasure})`);
      skus.push({ name: k.name, vcpu: k.vcpu, memoryGb: k.memoryGb, hourlyUsd: round((prices[0] ?? 0) * (k.azure.multiplier ?? 1)) });
    }
    out.push(finish(s, "azure", meters, skus));
    console.log("ok");
  }
  return out;
}

/** Azure unitOfMeasure such as "1M", "10K", "10", "1 GB/Month", "1 Hour" -> base-unit quantity. */
function unitOfMeasureQuantity(uom) {
  const m = String(uom).trim().match(/^([\d.]+)\s*([KM](?![A-Za-z]))?/);
  if (!m) return 1;
  const n = Number(m[1]);
  const mult = m[2] === "M" ? 1e6 : m[2] === "K" ? 1e3 : 1;
  return n * mult;
}

function finish(s, provider, meters, skus) {
  const entry = {
    id: s.id,
    provider,
    usageKind: s.usageKind,
    region: provider === "aws" ? "us-east-1" : "eastus",
    meters,
    caveats: s.caveats ?? [],
    sourceLabel: provider === "aws" ? "AWS Price List API (on-demand, us-east-1)" : "Azure Retail Prices API (pay-as-you-go, East US)",
    sourceUrl:
      provider === "aws"
        ? "https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/index.json"
        : "https://prices.azure.com/api/retail/prices",
    snapshotDate,
  };
  if (skus.length > 0) {
    entry.skus = skus;
    entry.skuByStrategy = s.skuByStrategy;
  }
  return entry;
}

const aws = await buildAws();
const azure = await buildAzure();

if (errors.length > 0) {
  console.error(`\n${errors.length} pricing spec problem(s):\n- ${errors.join("\n- ")}`);
  process.exit(1);
}

fs.writeFileSync(path.join(OUT_DIR, "aws.json"), `${JSON.stringify({ snapshotDate, services: aws }, null, 2)}\n`);
fs.writeFileSync(path.join(OUT_DIR, "azure.json"), `${JSON.stringify({ snapshotDate, services: azure }, null, 2)}\n`);
console.log(`\nWrote ${aws.length} AWS and ${azure.length} Azure pricing entries (snapshot ${snapshotDate}).`);
