import type { CloudCutEvent } from "@/src/types";

export const COMMUNICATION_EVENT_TYPES = new Set<CloudCutEvent["type"]>([
  "agent_handoff",
  "agent_message",
  "tool_call",
  "agent_finding",
  "agent_started",
  "agent_completed",
]);

export function isCommunicationEvent(event: CloudCutEvent): boolean {
  return COMMUNICATION_EVENT_TYPES.has(event.type);
}

export function eventTypeLabel(type: CloudCutEvent["type"]): string {
  switch (type) {
    case "tool_call":
      return "Tool";
    case "agent_handoff":
      return "Handoff";
    case "agent_message":
      return "Message";
    case "agent_finding":
      return "Finding";
    case "agent_started":
      return "Started";
    case "agent_completed":
      return "Done";
    default:
      return type.replaceAll("_", " ");
  }
}

export type EventDisplaySurface = "light" | "dark";

export function eventTypeBadgeClass(
  type: CloudCutEvent["type"],
  surface: EventDisplaySurface = "light",
): string {
  if (surface === "dark") {
    switch (type) {
      case "tool_call":
        return "border-emerald-700/60 bg-emerald-950/50 text-emerald-200";
      case "agent_handoff":
        return "border-sky-700/60 bg-sky-950/50 text-sky-200";
      case "agent_message":
        return "border-violet-700/60 bg-violet-950/50 text-violet-200";
      case "agent_finding":
        return "border-amber-700/60 bg-amber-950/50 text-amber-200";
      case "agent_failed":
        return "border-rose-700/60 bg-rose-950/50 text-rose-200";
      default:
        return "border-slate-700/60 bg-slate-900/60 text-slate-300";
    }
  }
  switch (type) {
    case "tool_call":
      return "border-emerald-300 bg-emerald-50 font-medium text-emerald-900";
    case "agent_handoff":
      return "border-sky-300 bg-sky-50 font-medium text-sky-900";
    case "agent_message":
      return "border-violet-300 bg-violet-50 font-medium text-violet-900";
    case "agent_finding":
      return "border-amber-300 bg-amber-50 font-medium text-amber-900";
    case "agent_failed":
      return "border-rose-300 bg-rose-50 font-medium text-rose-900";
    default:
      return "border-slate-300 bg-slate-100 font-medium text-slate-800";
  }
}

export function formatToolCallData(event: CloudCutEvent): string | undefined {
  if (event.type !== "tool_call" || !event.data) {
    return undefined;
  }
  const toolName =
    typeof event.data.toolName === "string"
      ? event.data.toolName
      : undefined;
  const args =
    event.data.arguments && typeof event.data.arguments === "object"
      ? (event.data.arguments as Record<string, unknown>)
      : undefined;
  if (!toolName && !args) {
    return undefined;
  }
  const argText = args
    ? Object.entries(args)
        .map(([k, v]) => `${k}=${String(v)}`)
        .join(", ")
    : "";
  return [toolName, argText].filter(Boolean).join(" · ");
}

export function speechLineFromEvent(event: CloudCutEvent): string {
  const prefix =
    event.type === "tool_call"
      ? "🔧 "
      : event.type === "agent_handoff"
        ? "→ "
        : "";
  const body =
    event.type === "tool_call" && event.title.startsWith("Tool:")
      ? `${event.title.replace(/^Tool:\s*/, "")}: ${event.message}`
      : `${event.title}: ${event.message}`;
  return `${prefix}${body}`.slice(0, 140);
}