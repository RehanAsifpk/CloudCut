import { getCatalogueForProvider } from "@/src/providers/load-catalogue";
import type { ArchitectureVariant, Provider, ReviewFinding } from "@/src/types";

/** Short names too generic to identify a service on their own. */
const GENERIC_SHORT_NAMES = new Set(["Functions", "Monitor", "DNS", "Batch", "Files", "Storage", "Search", "Language", "Speech", "Vision"]);

type ServiceName = { serviceId: string; provider: Provider; full: string; short?: string };

let cache: ServiceName[] | undefined;

function allServiceNames(): ServiceName[] {
  if (cache) return cache;
  cache = (["aws", "azure"] as const).flatMap((provider) =>
    getCatalogueForProvider(provider).map((s) => {
      const short = s.displayName.replace(/^(Amazon|AWS|Azure|Microsoft)\s+/, "").replace(/\s*\(.*\)$/, "");
      return {
        serviceId: s.id,
        provider,
        full: s.displayName.replace(/\s*\(.*\)$/, ""),
        short: short !== s.displayName && short.length >= 3 && !GENERIC_SHORT_NAMES.has(short) ? short : undefined,
      };
    }),
  );
  return cache;
}

function escape(re: string): string {
  return re.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function mentions(text: string, name: ServiceName): boolean {
  if (new RegExp(`\\b${escape(name.full)}\\b`, "i").test(text)) return true;
  return name.short !== undefined && new RegExp(`\\b${escape(name.short)}\\b`).test(text);
}

/**
 * False when a finding talks only about services (or the other provider) that this variant does not use —
 * e.g. an "Azure Functions cold start" finding attached to an AWS variant.
 */
export function findingBelongsToVariant(finding: ReviewFinding, variant: ArchitectureVariant): boolean {
  const text = `${finding.title} ${finding.description}`;
  const own = new Set(variant.components.map((c) => c.serviceId));
  let mentionsOwn = false;
  let mentionsForeign = false;
  for (const name of allServiceNames()) {
    if (!mentions(text, name)) continue;
    if (name.provider === variant.provider && own.has(name.serviceId)) mentionsOwn = true;
    else mentionsForeign = true;
  }
  if (mentionsOwn) return true;
  if (mentionsForeign) return false;
  const otherProvider = variant.provider === "aws" ? /\bAzure\b/ : /\b(AWS|Amazon)\b/;
  return !otherProvider.test(text);
}
