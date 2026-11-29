export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "component";
}

function stringFromUnknown(value: unknown): string {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const o = value as Record<string, unknown>;
    for (const key of [
      "risk",
      "title",
      "description",
      "text",
      "message",
      "summary",
    ]) {
      const part = o[key];
      if (typeof part === "string" && part.trim()) {
        return part.trim();
      }
    }
  }
  if (Array.isArray(value)) {
    const parts = value
      .map((v) => stringFromUnknown(v))
      .filter((s) => s && s !== "[object Object]");
    if (parts.length > 0) {
      return parts.join(" — ");
    }
  }
  const flat = String(value);
  return flat === "[object Object]" ? "" : flat;
}

export function arrayifyStrings(value: unknown, max = 50): string[] {
  if (Array.isArray(value)) {
    return value
      .map((v) => stringFromUnknown(v))
      .filter(Boolean)
      .slice(0, max);
  }
  if (typeof value === "object" && value !== null) {
    return Object.values(value as Record<string, unknown>)
      .map((v) => stringFromUnknown(v))
      .filter(Boolean)
      .slice(0, max);
  }
  if (typeof value === "string" && value.trim()) {
    return [value.trim()];
  }
  return [];
}

export function asString(value: unknown, fallback = ""): string {
  if (typeof value === "string" && value.trim()) {
    return value.trim();
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return fallback;
}

export function unwrapEnvelope(
  input: unknown,
  keys: string[],
): unknown {
  if (!input || typeof input !== "object") {
    return input;
  }
  const obj = input as Record<string, unknown>;
  for (const key of keys) {
    const nested = obj[key];
    if (nested && typeof nested === "object" && !Array.isArray(nested)) {
      return nested;
    }
  }
  return input;
}

export function pickEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  const raw = asString(value).toLowerCase();
  if ((allowed as readonly string[]).includes(raw)) {
    return raw as T;
  }
  return fallback;
}