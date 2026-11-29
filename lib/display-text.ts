/** Normalize report list items (handles legacy object-shaped risks in sessionStorage). */
export function displayListItem(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const o = value as Record<string, unknown>;
    for (const key of ["risk", "title", "description", "text", "message"]) {
      const part = o[key];
      if (typeof part === "string" && part.trim()) {
        return part.trim();
      }
    }
    try {
      return JSON.stringify(value);
    } catch {
      return "Risk item";
    }
  }
  return String(value ?? "");
}