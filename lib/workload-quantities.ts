/**
 * Deterministic workload quantities extracted from the project brief (and clarification answers).
 *
 * Every quantity keeps its unit and time basis and is labelled stated / derived / assumed / unknown.
 * Derived values carry the formula used. Daily volumes are never divided by 30; averages are never
 * presented as peaks.
 */

export type QuantityBasis = "stated" | "derived" | "assumed" | "unknown";
export type QuantityPeriod = "hour" | "day" | "week" | "month" | "year" | "run" | "total";

export type WorkloadQuantity = {
  key: string;
  label: string;
  value?: number;
  min?: number;
  max?: number;
  unit: string;
  per?: QuantityPeriod;
  basis: QuantityBasis;
  formula?: string;
  source?: string;
};

export type WorkloadProfile = {
  quantities: WorkloadQuantity[];
  unknowns: string[];
  notes: string[];
};

export const DAYS_PER_MONTH = 30;
export const DAYS_PER_YEAR = 365;
const GB_PER_TB = 1000;

const WORD_NUMBERS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, eighteen: 18, twenty: 20, thirty: 30, forty: 40, fifty: 50, hundred: 100,
};

const NUM = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`;
const WORD_NUM = "one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|eighteen|twenty|thirty";
const SCALE = String.raw`(?:\s*(k|thousand|m|million|mn|bn|billion)\b)?`;

const PERIOD_WORDS: Array<[RegExp, QuantityPeriod]> = [
  [/\b(daily|nightly|per day|a day|each day|every day|\/\s*day|per 24 ?h)/i, "day"],
  [/\b(hourly|per hour|an hour|each hour|every hour|\/\s*h(ou)?r)\b/i, "hour"],
  [/\b(weekly|per week|a week|each week|every week|\/\s*week)\b/i, "week"],
  [/\b(monthly|per month|a month|each month|every month|\/\s*mo(nth)?)\b/i, "month"],
  [/\b(yearly|annually|per year|a year|each year|every year|\/\s*y(ea)?r)\b/i, "year"],
];

const DAYS_IN: Record<QuantityPeriod, number> = { hour: 1 / 24, day: 1, week: 7, month: DAYS_PER_MONTH, year: DAYS_PER_YEAR, run: 1, total: 1 };

export function parseNumber(raw: string, scale?: string): number {
  const lower = raw.toLowerCase();
  const base = WORD_NUMBERS[lower] ?? Number(lower.replace(/,/g, ""));
  const s = scale?.toLowerCase();
  const factor = s === "k" || s === "thousand" ? 1e3 : s === "m" || s === "million" || s === "mn" ? 1e6 : s === "bn" || s === "billion" ? 1e9 : 1;
  return base * factor;
}

function toGb(value: number, unit: string): number {
  const u = unit.toUpperCase();
  if (u === "PB") return value * GB_PER_TB * GB_PER_TB;
  if (u === "TB") return value * GB_PER_TB;
  if (u === "MB") return value / GB_PER_TB;
  if (u === "KB") return value / (GB_PER_TB * GB_PER_TB);
  return value;
}

function retentionToDays(value: number, unit: string): number {
  const u = unit.toLowerCase();
  if (u.startsWith("year")) return value * DAYS_PER_YEAR;
  if (u.startsWith("month")) return value * DAYS_PER_MONTH;
  if (u.startsWith("week")) return value * 7;
  return value;
}

export function formatGb(gb: number): string {
  if (gb >= GB_PER_TB) {
    const tb = gb / GB_PER_TB;
    return `${Number(tb.toFixed(tb >= 100 ? 0 : 1)).toLocaleString("en-US")} TB`;
  }
  return `${Number(gb.toFixed(gb >= 10 ? 0 : 2)).toLocaleString("en-US")} GB`;
}

function fmt(n: number): string {
  if (n !== 0 && Math.abs(n) < 0.1) return Number(n.toPrecision(2)).toString();
  return Number(n.toFixed(n >= 100 ? 0 : 2)).toLocaleString("en-US");
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?;])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function periodAfter(after: string): QuantityPeriod | undefined {
  const cut = after.search(/\b(retain|retention|kept|keep|stored? for|for (?:\d|a |an |one|two|three))/i);
  const window = (cut >= 0 ? after.slice(0, cut) : after).slice(0, 60);
  const clause = window.split(/[.;]/)[0] ?? "";
  for (const [re, period] of PERIOD_WORDS) {
    if (re.test(clause)) return period;
  }
  return undefined;
}

function periodBefore(before: string): QuantityPeriod | undefined {
  const tail = before.slice(-40);
  const m = /\b(daily|nightly|hourly|weekly|monthly|yearly|annual(?:ly)?)\b[^.;]{0,30}$/i.exec(tail);
  if (!m) return undefined;
  const w = m[1]!.toLowerCase();
  return w === "daily" || w === "nightly" ? "day" : w === "hourly" ? "hour" : w === "weekly" ? "week" : w === "monthly" ? "month" : "year";
}

type Collector = {
  add: (q: WorkloadQuantity) => void;
  has: (key: string) => boolean;
  get: (key: string) => WorkloadQuantity | undefined;
  list: WorkloadQuantity[];
};

function collector(): Collector {
  const list: WorkloadQuantity[] = [];
  return {
    list,
    has: (key) => list.some((q) => q.key === key),
    get: (key) => list.find((q) => q.key === key),
    add: (q) => {
      if (!list.some((x) => x.key === q.key)) list.push(q);
    },
  };
}

// ---------- extraction passes ----------

function extractDataVolumes(sentences: string[], c: Collector, notes: string[]): void {
  const re = new RegExp(String.raw`(?:~|about|around|approximately|roughly|up to|over)?\s*(${NUM})\s*(PB|TB|GB|MB)\b`, "gi");
  for (const sentence of sentences) {
    for (const m of sentence.matchAll(re)) {
      const start = m.index ?? 0;
      const end = start + m[0].length;
      const before = sentence.slice(Math.max(0, start - 50), start);
      const after = sentence.slice(end, end + 80);
      const gb = toGb(parseNumber(m[1]!), m[2]!);
      const period = periodAfter(after) ?? periodBefore(before);
      const quote = sentence.slice(Math.max(0, start - 30), Math.min(sentence.length, end + 30)).trim();
      if (period) {
        const processed = /\b(processed|curated|transformed|output|cleaned)\b[^.]{0,25}$/i.test(before);
        const key = processed ? "processedOutput" : "dataIngest";
        if (c.has(`${key}Daily`)) continue;
        const daily = gb / DAYS_IN[period];
        c.add({
          key: `${key}Daily`,
          label: processed ? "Processed output per day" : "Data received per day",
          value: daily,
          unit: "GB",
          per: "day",
          basis: period === "day" ? "stated" : "derived",
          formula: period === "day" ? undefined : `${fmt(gb)} GB per ${period} ÷ ${fmt(DAYS_IN[period])} days`,
          source: quote,
        });
        continue;
      }
      if (/\b(files?|objects?|records?|messages?|payloads?|documents?)\b[^.]{0,20}$/i.test(before) || /^\s*(files?|objects?|each|per file)\b/i.test(after)) {
        c.add({ key: "avgFileSizeMb", label: "Average file/object size", value: gb * GB_PER_TB, unit: "MB", basis: "stated", source: quote });
      } else if (/\b(database|db|postgres|mysql|sql)\b/i.test(before + after)) {
        c.add({ key: "databaseSizeGb", label: "Database size", value: gb, unit: "GB", per: "total", basis: "stated", source: quote });
      } else if (/\b(total|currently|existing|historical|backfill|initial|already)\b/i.test(before + after)) {
        c.add({ key: "existingDataGb", label: "Existing data to migrate", value: gb, unit: "GB", per: "total", basis: "stated", source: quote });
      } else {
        notes.push(`Data size "${quote}" has no time basis; not used as a throughput.`);
      }
    }
  }
}

function extractWindow(sentences: string[], c: Collector): void {
  const re = new RegExp(String.raw`(?:within|in under|in less than|under|no more than|completes? in|finish(?:es)? in|done in)\s+(${NUM}|${WORD_NUM})\s*(hours?|hrs?|h\b|minutes?|mins?)`, "i");
  const re2 = new RegExp(String.raw`(${NUM}|${WORD_NUM})[- ](hour|minute)\s+(?:processing\s+|batch\s+)?(window|sla|deadline)`, "i");
  for (const sentence of sentences) {
    if (!/process|pipeline|job|batch|complete|finish|sla|window|etl|load/i.test(sentence)) continue;
    const m = re.exec(sentence) ?? re2.exec(sentence);
    if (!m) continue;
    const n = parseNumber(m[1]!);
    const hours = /^min/i.test(m[2]!) ? n / 60 : n;
    c.add({ key: "processingWindowHours", label: "Processing completion window", value: hours, unit: "hours", per: "run", basis: "stated", source: m[0] });
    return;
  }
}

function extractRunFrequency(sentences: string[], c: Collector): void {
  for (const sentence of sentences) {
    const every = /\bevery\s+(\d+|two|three|four|six|twelve)\s+hours?\b/i.exec(sentence);
    if (every && /pipeline|job|batch|etl|run|process|sync|import|load/i.test(sentence)) {
      const n = parseNumber(every[1]!);
      c.add({ key: "runsPerDay", label: "Pipeline runs per day", value: 24 / n, unit: "runs", per: "day", basis: "stated", source: every[0] });
      return;
    }
    const m =
      /\b(daily|nightly|hourly|weekly|once a day|every day|every night)\s+(?:[\w-]+\s+){0,2}?(pipeline|processing|batch|jobs?|runs?|etl|loads?|refresh|imports?|sync|ingestion)/i.exec(sentence) ??
      /\b(pipeline|jobs?|batch|etl|processing|sync|import)\b[^.]{0,40}?\b(?:runs?|executes?|is scheduled|scheduled|happens)\s+(daily|nightly|hourly|weekly|once a day|every day|every night)\b/i.exec(sentence);
    if (!m) continue;
    const word = (/^(daily|nightly|hourly|weekly|once a day|every day|every night)$/i.test(m[1]!) ? m[1]! : m[2]!).toLowerCase();
    const perDay = word === "hourly" ? 24 : word === "weekly" ? 1 / 7 : 1;
    c.add({ key: "runsPerDay", label: "Pipeline runs per day", value: perDay, unit: "runs", per: "day", basis: "stated", source: m[0] });
    return;
  }
}

const DATASET_PATTERNS: Array<[RegExp, "raw" | "processed" | "failed" | "logs"]> = [
  [/\b(failed|error|rejected|invalid|quarantin\w*|dead[- ]letter)\b/i, "failed"],
  [/\b(processed|curated|transformed|clean(?:ed)?|output|aggregated|enriched)\b/i, "processed"],
  [/\b(raw|source|landing|ingested|original)\b/i, "raw"],
  [/\b(logs?|audit)\b/i, "logs"],
];

function extractRetention(sentences: string[], c: Collector): void {
  const forRe = new RegExp(String.raw`\bfor\s+(?:at least\s+|up to\s+)?(${NUM}|${WORD_NUM}|a|an)\s*(years?|months?|weeks?|days?)\b`, "gi");
  const altRe = new RegExp(String.raw`(?:(${NUM}|${WORD_NUM})[- ](years?|months?|days?)\s+retention|retention(?: period)?(?: of)?\s+(${NUM}|${WORD_NUM})\s*(years?|months?|days?))`, "gi");
  for (const sentence of sentences) {
    if (!/retain|retention|kept|keep|store|archiv|preserv/i.test(sentence)) continue;
    const hits: Array<{ index: number; days: number; text: string }> = [];
    for (const m of sentence.matchAll(forRe)) {
      hits.push({ index: m.index ?? 0, days: retentionToDays(parseNumber(m[1]!), m[2]!), text: m[0] });
    }
    for (const m of sentence.matchAll(altRe)) {
      const n = m[1] ?? m[3];
      const u = m[2] ?? m[4];
      if (n && u) hits.push({ index: m.index ?? 0, days: retentionToDays(parseNumber(n), u), text: m[0] });
    }
    let prevEnd = 0;
    for (const hit of hits.sort((a, b) => a.index - b.index)) {
      const scope = sentence.slice(prevEnd, hit.index);
      prevEnd = hit.index + hit.text.length;
      let dataset: string = "data";
      let best = -1;
      for (const [re, name] of DATASET_PATTERNS) {
        const all = [...scope.matchAll(new RegExp(re.source, "gi"))];
        const last = all[all.length - 1];
        if (last && (last.index ?? 0) > best) {
          best = last.index ?? 0;
          dataset = name;
        }
      }
      const key = `${dataset}RetentionDays`;
      c.add({
        key,
        label: dataset === "data" ? "Data retention" : `${dataset[0]!.toUpperCase()}${dataset.slice(1)} data retention`,
        value: hit.days,
        unit: "days",
        per: "total",
        basis: "stated",
        source: `${scope.trim().split(/\s+/).slice(-5).join(" ")} ${hit.text}`.trim(),
      });
    }
  }
}

const ROLE_KEYS: Array<[RegExp, string, string]> = [
  [/^registered users?$/i, "registeredUsers", "Registered users"],
  [/^(daily active users?|dau)$/i, "dailyActiveUsers", "Daily active users"],
  [/^(monthly active users?|mau)$/i, "monthlyActiveUsers", "Monthly active users"],
  [/^active users?$/i, "activeUsers", "Active users (period not stated)"],
  [/^concurrent users?$/i, "peakConcurrentUsers", "Peak concurrent users"],
  [/^dashboard (users?|viewers?|consumers?)$/i, "dashboardUsers", "Dashboard users"],
  [/^(data )?analysts?$/i, "analysts", "Analysts"],
  [/^business users?$/i, "businessUsers", "Business users"],
  [/^data scientists?$/i, "dataScientists", "Data scientists"],
  [/^(data engineers?|engineers?|developers?)$/i, "dataEngineers", "Engineers operating the platform"],
  [/^(admins?|administrators?)$/i, "admins", "Administrators"],
  [/^employees?$/i, "employees", "Employees"],
  [/^(customers?|users?|visitors?|shoppers?)$/i, "users", "Users (activity not stated)"],
];

const ROLE_RE = new RegExp(
  String.raw`(?:~|about|around|approximately|roughly|over|up to|nearly)?\s*(${NUM})${SCALE}\s+(registered users?|daily active users?|monthly active users?|active users?|concurrent users?|dashboard (?:users?|viewers?|consumers?)|business users?|data analysts?|analysts?|data scientists?|data engineers?|engineers?|developers?|admins?|administrators?|employees?|customers?|users?|visitors?|shoppers?|DAU|MAU)\b`,
  "gi",
);

function isConcurrencySentence(s: string): boolean {
  return /concurren|simultaneous|at the same time|at once/i.test(s);
}

function extractRoles(sentences: string[], c: Collector): void {
  for (const sentence of sentences) {
    const concurrency = isConcurrencySentence(sentence);
    for (const m of sentence.matchAll(ROLE_RE)) {
      const start = m.index ?? 0;
      const before = sentence.slice(Math.max(0, start - 8), start);
      if (/(?:\bto|-|–)\s*$/i.test(before)) continue;
      const role = m[3]!;
      const entry = ROLE_KEYS.find(([re]) => re.test(role.trim()));
      if (!entry) continue;
      const [, key, label] = entry;
      if (concurrency && key !== "peakConcurrentUsers") continue;
      const after = sentence.slice(start + m[0].length, start + m[0].length + 30);
      if (/^\s*(per|a|each|every)\s+(day|month|hour|week|year)/i.test(after) && key === "users") {
        const period = periodAfter(after) ?? "month";
        c.add({ key: `usersPer${period[0]!.toUpperCase()}${period.slice(1)}`, label: `Users per ${period}`, value: parseNumber(m[1]!, m[2]), unit: "users", per: period, basis: "stated", source: m[0].trim() });
        continue;
      }
      c.add({ key, label, value: parseNumber(m[1]!, m[2]), unit: "users", basis: "stated", source: m[0].trim() });
    }
  }
}

function extractConcurrency(sentences: string[], c: Collector): void {
  const range = new RegExp(String.raw`(${NUM}|${WORD_NUM})\s*(?:to|-|–|and)\s*(${NUM}|${WORD_NUM})${SCALE}\s+([a-z][a-z ]{0,30}?)\b(?=\s|,|\.|$)`, "i");
  const single = new RegExp(String.raw`(${NUM})${SCALE}\s+(?:concurrent|simultaneous)\s+([a-z]+)`, "i");
  for (const sentence of sentences) {
    if (!isConcurrencySentence(sentence)) continue;
    const query = /analyst|dashboard|query|queries|report|viewer|bi\b/i.test(sentence);
    const key = query ? "peakConcurrentQueryUsers" : "peakConcurrentUsers";
    const label = query ? "Peak concurrent query users (analysts/dashboards)" : "Peak concurrent users";
    const r = range.exec(sentence);
    if (r) {
      const min = parseNumber(r[1]!);
      const max = parseNumber(r[2]!, r[3]);
      if (max >= min && max > 0) {
        c.add({ key, label, min, max, value: max, unit: "users", basis: "stated", source: r[0].trim() });
        continue;
      }
    }
    const s = single.exec(sentence);
    if (s) c.add({ key, label, value: parseNumber(s[1]!, s[2]), unit: "users", basis: "stated", source: s[0].trim() });
  }
}

function extractBudget(sentences: string[], c: Collector): void {
  for (const sentence of sentences) {
    if (!/budget|spend|cost (?:cap|limit|ceiling)/i.test(sentence)) continue;
    const m = new RegExp(String.raw`\$\s?(${NUM})${SCALE}`, "i").exec(sentence);
    if (!m) continue;
    const annual = /\b(year|annual)/i.test(sentence) && !/\bmonth/i.test(sentence);
    const v = parseNumber(m[1]!, m[2]);
    c.add({
      key: "monthlyBudgetUsd",
      label: "Monthly budget",
      value: annual ? v / 12 : v,
      unit: "USD",
      per: "month",
      basis: annual ? "derived" : "stated",
      formula: annual ? `$${fmt(v)} per year ÷ 12` : undefined,
      source: m[0],
    });
    return;
  }
}

const COUNT_STOP = /^(gb|tb|mb|pb|kb|hours?|hrs?|minutes?|mins?|seconds?|secs?|days?|weeks?|months?|years?|percent|times|x|am|pm|usd|dollars?|of|to|and|or|the|daily|monthly|hourly|weekly|yearly)$/i;

function extractCounts(sentences: string[], c: Collector): void {
  const re = new RegExp(String.raw`(${NUM})${SCALE}\s+(?:new\s+|incoming\s+|inbound\s+|outbound\s+)?([a-z][a-z-]+)(?:\s+([a-z][a-z-]+))?`, "gi");
  for (const sentence of sentences) {
    if (isConcurrencySentence(sentence)) continue;
    for (const m of sentence.matchAll(re)) {
      let noun = m[3]!.toLowerCase();
      const second = m[4]?.toLowerCase();
      if (COUNT_STOP.test(noun)) continue;
      if (ROLE_KEYS.some(([r]) => r.test(noun) || (second && r.test(`${noun} ${second}`)))) continue;
      const useSecond = Boolean(second && !COUNT_STOP.test(second) && /s$/.test(second) && !/s$/.test(noun));
      if (useSecond) noun = `${noun} ${second}`;
      if (!/s$/.test(noun) && !/(data|traffic|mail)$/.test(noun)) continue;
      const start = m.index ?? 0;
      const end = useSecond || !second ? start + m[0].length : start + m[0].length - second.length - 1;
      const period = periodAfter(sentence.slice(end, end + 50)) ?? periodBefore(sentence.slice(Math.max(0, start - 40), start));
      if (!period) continue;
      const camel = noun.replace(/[- ]+([a-z])/g, (_, ch: string) => ch.toUpperCase());
      const key = `${camel}Per${period[0]!.toUpperCase()}${period.slice(1)}`;
      c.add({ key, label: `${noun} per ${period}`, value: parseNumber(m[1]!, m[2]), unit: noun, per: period, basis: "stated", source: m[0].trim() });
    }
  }
}

function extractMisc(text: string, c: Collector): void {
  const spike = /(\d+(?:\.\d+)?)\s*(?:x|×|times)\s+(?:normal |the usual |average |baseline )?(?:traffic|load|requests|orders|volume)?[^.]{0,40}?(?:spike|peak|burst|holiday|sale|promotion|campaign)|(?:spike|peak|burst)s?[^.]{0,40}?(\d+(?:\.\d+)?)\s*(?:x|×|times)/i.exec(text);
  if (spike) {
    const v = Number(spike[1] ?? spike[2]);
    if (v > 1) c.add({ key: "peakToAverageRatio", label: "Peak-to-average traffic multiplier", value: v, unit: "×", basis: "stated", source: spike[0] });
  }
  const compression = /compress\w*[^.]{0,40}?(\d+(?:\.\d+)?)\s*(?:x|×|:1|to 1)/i.exec(text) ?? /(\d+(?:\.\d+)?)\s*(?:x|×|:1)\s+compression/i.exec(text);
  if (compression) c.add({ key: "compressionRatio", label: "Compression ratio", value: Number(compression[1]), unit: "×", basis: "stated", source: compression[0] });
  const ratio = /processed (?:data|output)[^.]{0,40}?(\d+(?:\.\d+)?)\s*%\s+of\s+(?:the\s+)?raw/i.exec(text);
  if (ratio) c.add({ key: "processedToRawRatio", label: "Processed size ÷ raw size", value: Number(ratio[1]) / 100, unit: "ratio", basis: "stated", source: ratio[0] });
  const complexity = /\b(simple|light(?:weight)?|heavy|complex|joins?|aggregations?|deduplicat\w+|machine learning|ml|enrich\w*|parsing|validat\w+|clean\w*|transform\w*)\b/gi;
  const words = [...new Set([...text.matchAll(complexity)].map((m) => m[1]!.toLowerCase()))];
  if (words.length > 0) c.add({ key: "transformationSignals", label: "Transformation steps mentioned", value: words.length, unit: "signals", basis: "stated", source: words.join(", ") });
  if (/\b(external|partner|third[- ]party|vendor|public)\s+(apis?|sources?|services?)\b|\bapis?\b[^.]{0,30}\b(enrich|verif|lookup|partner)/i.test(text)) {
    c.add({ key: "externalApiSources", label: "External API sources", value: 1, unit: "flag", basis: "stated", source: "external/partner APIs mentioned" });
  }
  if (/\bfailed records?|rejected records?|quarantin|dead[- ]letter|stored separately\b/i.test(text)) {
    c.add({ key: "failedRecordsStored", label: "Failed records kept separately", value: 1, unit: "flag", basis: "stated", source: "failed records stored separately" });
  }
}

// ---------- derivations ----------

const PROCESSED_RATIO_ASSUMED = { value: 0.5, min: 0.25, max: 1 };
const FAILED_RATIO_ASSUMED = { value: 0.01, min: 0.005, max: 0.05 };

function derive(c: Collector, unknowns: string[], notes: string[]): void {
  const ingest = c.get("dataIngestDaily");
  if (ingest?.value !== undefined) {
    const d = ingest.value;
    c.add({ key: "dataIngestMonthly", label: "Data received per month (30-day month)", value: d * DAYS_PER_MONTH, unit: "GB", per: "month", basis: "derived", formula: `${fmt(d)} GB/day × 30 days = ${formatGb(d * DAYS_PER_MONTH)}` });
    c.add({ key: "dataIngestYearly", label: "Data received per year", value: d * DAYS_PER_YEAR, unit: "GB", per: "year", basis: "derived", formula: `${fmt(d)} GB/day × 365 days = ${formatGb(d * DAYS_PER_YEAR)}` });
  }

  const runs = c.get("runsPerDay");
  if (runs?.value !== undefined) {
    c.add({ key: "monthlyRuns", label: "Pipeline runs per month", value: runs.value * DAYS_PER_MONTH, unit: "runs", per: "month", basis: "derived", formula: `${fmt(runs.value)} run(s)/day × 30 days` });
    if (ingest?.value !== undefined) {
      const perRun = ingest.value / runs.value;
      c.add({ key: "dataPerRunGb", label: "Data processed per run", value: perRun, unit: "GB", per: "run", basis: "derived", formula: `${fmt(ingest.value)} GB/day ÷ ${fmt(runs.value)} run(s)/day` });
    }
  } else if (ingest?.value !== undefined) {
    unknowns.push("Pipeline run frequency not stated (daily volume known)");
  }

  const generic = c.get("dataRetentionDays");
  const rawRet = c.get("rawRetentionDays") ?? (generic ? { ...generic, key: "rawRetentionDays", label: "Raw data retention", basis: "derived" as const, formula: "general retention applies to raw data" } : undefined);
  if (rawRet && !c.has("rawRetentionDays")) c.add(rawRet);
  if (ingest?.value !== undefined) {
    if (rawRet?.value !== undefined) {
      const total = ingest.value * rawRet.value;
      c.add({
        key: "rawStoredAtRetentionGb",
        label: "Raw data stored at full retention (before compression or lifecycle)",
        value: total,
        unit: "GB",
        per: "total",
        basis: "derived",
        formula: `${fmt(ingest.value)} GB/day × ${fmt(rawRet.value)} days = ${formatGb(total)}`,
      });
    } else {
      unknowns.push("Raw data retention period not stated — storage growth is unbounded until a retention rule is set");
    }

    const processedDaily = c.get("processedOutputDaily");
    const statedRatio = c.get("processedToRawRatio");
    let procRet = c.get("processedRetentionDays");
    if (!procRet && generic) {
      procRet = { ...generic, key: "processedRetentionDays", label: "Processed data retention", basis: "derived", formula: "general retention applies to processed data" };
      c.add(procRet);
    }
    if (processedDaily?.value !== undefined) {
      c.add({ key: "processedToRawRatio", label: "Processed size ÷ raw size", value: processedDaily.value / ingest.value, unit: "ratio", basis: "derived", formula: `${fmt(processedDaily.value)} GB ÷ ${fmt(ingest.value)} GB` });
    } else if (!statedRatio && (procRet || c.has("transformationSignals"))) {
      c.add({
        key: "processedToRawRatio",
        label: "Processed size ÷ raw size",
        value: PROCESSED_RATIO_ASSUMED.value,
        min: PROCESSED_RATIO_ASSUMED.min,
        max: PROCESSED_RATIO_ASSUMED.max,
        unit: "ratio",
        basis: "assumed",
        formula: "assumption: cleaned/columnar output is 25–100% of raw size (0.5 used as the midpoint)",
      });
      unknowns.push("Processed output size per day not stated (assumed 25–100% of raw, midpoint 50%)");
    }
    const ratio = c.get("processedToRawRatio");
    if (procRet?.value !== undefined && ratio?.value !== undefined) {
      const v = ingest.value * ratio.value * procRet.value;
      c.add({
        key: "processedStoredAtRetentionGb",
        label: "Processed data stored at full retention",
        value: v,
        min: ratio.min !== undefined ? ingest.value * ratio.min * procRet.value : undefined,
        max: ratio.max !== undefined ? ingest.value * ratio.max * procRet.value : undefined,
        unit: "GB",
        per: "total",
        basis: ratio.basis === "assumed" ? "assumed" : "derived",
        formula: `${fmt(ingest.value)} GB/day × ${ratio.basis === "assumed" ? `${ratio.min}–${ratio.max} (mid ${ratio.value})` : fmt(ratio.value)} × ${fmt(procRet.value)} days`,
      });
    }

    if (c.has("failedRecordsStored")) {
      const failedRet = c.get("failedRetentionDays") ?? (rawRet ? { ...rawRet, key: "failedRetentionDays" } : undefined);
      c.add({
        key: "failedToRawRatio",
        label: "Failed records ÷ raw volume",
        value: FAILED_RATIO_ASSUMED.value,
        min: FAILED_RATIO_ASSUMED.min,
        max: FAILED_RATIO_ASSUMED.max,
        unit: "ratio",
        basis: "assumed",
        formula: "assumption: 0.5–5% of records fail validation (1% used)",
      });
      if (failedRet?.value !== undefined) {
        if (!c.has("failedRetentionDays")) {
          c.add({ ...failedRet, label: "Failed records retention", basis: "assumed", formula: "not stated — assumed to follow raw retention" });
        }
        c.add({
          key: "failedStoredAtRetentionGb",
          label: "Failed records stored at retention",
          value: ingest.value * FAILED_RATIO_ASSUMED.value * failedRet.value,
          min: ingest.value * FAILED_RATIO_ASSUMED.min * failedRet.value,
          max: ingest.value * FAILED_RATIO_ASSUMED.max * failedRet.value,
          unit: "GB",
          per: "total",
          basis: "assumed",
          formula: `${fmt(ingest.value)} GB/day × 0.5–5% × ${fmt(failedRet.value)} days`,
        });
      }
    }
    if (!c.has("compressionRatio")) {
      notes.push("No compression ratio stated: storage is modelled uncompressed; columnar compression is listed as a reduction option, not applied.");
    }
    if (!c.has("avgFileSizeMb")) unknowns.push("File count and average file size not stated (affects request and lifecycle transition charges)");
  }

  for (const q of [...c.list]) {
    if (q.basis !== "stated" || q.unit === "GB" || q.unit === "users" || q.key === "runsPerDay" || q.value === undefined || !/Per(Day|Week|Hour)$/.test(q.key)) continue;
    const factor = q.per === "day" ? DAYS_PER_MONTH : q.per === "week" ? DAYS_PER_MONTH / 7 : DAYS_PER_MONTH * 24;
    const key = q.key.replace(/Per(Day|Week|Hour)$/, "PerMonth");
    c.add({
      key,
      label: `${q.unit} per month (average)`,
      value: q.value * factor,
      unit: q.unit,
      per: "month",
      basis: "derived",
      formula: `${fmt(q.value)} ${q.unit}/${q.per} × ${fmt(factor)} (average, not peak)`,
    });
  }

  const named = ["analysts", "dashboardUsers", "businessUsers", "dataScientists"].map((k) => c.get(k)).filter((q): q is WorkloadQuantity => q?.value !== undefined);
  if (named.length > 0) {
    const total = named.reduce((s, q) => s + q.value!, 0);
    c.add({
      key: "namedAnalyticsUsers",
      label: "Named analytics users (not monthly active app users)",
      value: total,
      unit: "users",
      basis: "derived",
      formula: named.map((q) => `${q.value} ${q.label.toLowerCase()}`).join(" + "),
    });
  }

  if (c.has("namedAnalyticsUsers") && !c.has("monthlyQueries")) {
    unknowns.push("Query frequency and data scanned per query not stated (analytics cost shown as a range)");
  }
  if (c.has("dataIngestDaily") && !c.has("transformationSignals")) {
    unknowns.push("Transformation complexity not stated");
  }
  if (c.has("externalApiSources")) unknowns.push("External API rate limits and request volume per run not stated");
}

export function extractWorkloadProfile(text: string): WorkloadProfile {
  const sentences = splitSentences(text);
  const c = collector();
  const unknowns: string[] = [];
  const notes: string[] = [];
  extractDataVolumes(sentences, c, notes);
  extractWindow(sentences, c);
  extractRunFrequency(sentences, c);
  extractRetention(sentences, c);
  extractRoles(sentences, c);
  extractConcurrency(sentences, c);
  extractBudget(sentences, c);
  extractCounts(sentences, c);
  extractMisc(text, c);
  derive(c, unknowns, notes);
  return { quantities: c.list, unknowns: [...new Set(unknowns)], notes };
}

export function profileValue(profile: WorkloadProfile | undefined, key: string): number | undefined {
  const q = profile?.quantities.find((x) => x.key === key);
  return q?.value;
}

export function profileQuantity(profile: WorkloadProfile | undefined, key: string): WorkloadQuantity | undefined {
  return profile?.quantities.find((x) => x.key === key);
}

/** One-line description of a quantity, e.g. "50 GB/day (stated)" or "1.5 TB/month (derived: 50 GB/day × 30 days)". */
export function describeQuantity(q: WorkloadQuantity): string {
  const amount =
    q.unit === "GB"
      ? q.min !== undefined && q.max !== undefined
        ? `${formatGb(q.min)}–${formatGb(q.max)}`
        : formatGb(q.value ?? 0)
      : q.min !== undefined && q.max !== undefined
        ? `${fmt(q.min)}–${fmt(q.max)} ${q.unit}`
        : `${fmt(q.value ?? 0)} ${q.unit === "USD" ? "USD" : q.unit}`;
  const per = q.per && q.per !== "total" ? `/${q.per}` : "";
  const why = q.formula ? `: ${q.formula}` : "";
  return `${q.label}: ${amount}${per} (${q.basis}${why})`;
}
