// Fetch helpers for the official public price lists:
//  - AWS Price List bulk API (CSV, streamed): https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/{offer}/current/{region}/index.csv
//  - Azure Retail Prices API: https://prices.azure.com/api/retail/prices
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { Readable } from "node:stream";

const CACHE_DIR = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), ".cache");

function ensureCache() {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

function parseCsvLine(line) {
  const out = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

/** Streams the AWS bulk CSV once, caching only OnDemand rows (as JSONL) for later filtering. */
export async function loadAwsOnDemandRows(offer, region) {
  ensureCache();
  const cacheFile = path.join(CACHE_DIR, `aws-${offer}-${region}.jsonl`);
  if (!fs.existsSync(cacheFile)) {
    const url = `https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/${offer}/current/${region}/index.csv`;
    const res = await fetch(url);
    if (!res.ok || !res.body) {
      throw new Error(`AWS ${offer}/${region}: HTTP ${res.status}`);
    }
    const rl = readline.createInterface({
      input: Readable.fromWeb(res.body),
      crlfDelay: Infinity,
    });
    const tmp = `${cacheFile}.tmp`;
    const outStream = fs.createWriteStream(tmp);
    let header = null;
    let lineNo = 0;
    for await (const line of rl) {
      lineNo += 1;
      if (lineNo <= 5) {
        continue;
      }
      const cells = parseCsvLine(line);
      if (!header) {
        header = cells;
        continue;
      }
      const termIdx = header.indexOf("TermType");
      if (cells[termIdx] !== "OnDemand") {
        continue;
      }
      const row = {};
      header.forEach((h, i) => {
        if (cells[i] !== undefined && cells[i] !== "") {
          row[h] = cells[i];
        }
      });
      outStream.write(`${JSON.stringify(row)}\n`);
    }
    await new Promise((resolve) => outStream.end(resolve));
    fs.renameSync(tmp, cacheFile);
  }
  return fs
    .readFileSync(cacheFile, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
}

/** Queries the Azure Retail Prices API (all pages) for an OData filter, cached by filter text. */
export async function loadAzureRows(filter) {
  ensureCache();
  const key = createHash("sha1").update(filter).digest("hex");
  const cacheFile = path.join(CACHE_DIR, `azure-${key}.json`);
  if (fs.existsSync(cacheFile)) {
    return JSON.parse(fs.readFileSync(cacheFile, "utf8"));
  }
  let url = `https://prices.azure.com/api/retail/prices?api-version=2023-01-01-preview&$filter=${encodeURIComponent(filter)}`;
  const items = [];
  while (url) {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Azure ${filter}: HTTP ${res.status}`);
    }
    const body = await res.json();
    items.push(...(body.Items ?? []));
    url = body.NextPageLink;
  }
  fs.writeFileSync(cacheFile, JSON.stringify(items));
  return items;
}
