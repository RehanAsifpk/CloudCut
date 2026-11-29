/** Drop duplicate strings while preserving first-seen order. */
export function dedupeStringsPreserveOrder(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (seen.has(item)) {
      continue;
    }
    seen.add(item);
    out.push(item);
  }
  return out;
}

function tokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2),
  );
}

/** Drop strings that repeat an earlier one with different wording (≥80% token overlap with the shorter text). */
export function dedupeNearDuplicates(items: string[]): string[] {
  const kept: Array<{ text: string; tokens: Set<string> }> = [];
  for (const item of items) {
    const t = tokens(item);
    const dup = kept.some((k) => {
      const shared = [...t].filter((w) => k.tokens.has(w)).length;
      const smaller = Math.min(t.size, k.tokens.size);
      return smaller > 0 && shared / smaller >= 0.8;
    });
    if (!dup) kept.push({ text: item, tokens: t });
  }
  return kept.map((k) => k.text);
}

/** Remove repeated paragraphs (blank-line separated) from composed prose. */
export function dedupeParagraphs(text: string): string {
  return dedupeNearDuplicates(text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)).join("\n\n");
}