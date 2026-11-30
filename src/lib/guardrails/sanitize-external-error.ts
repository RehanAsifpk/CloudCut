/** Strip provider URLs and token-like substrings before logs, API responses, or committed artifacts. */
export function sanitizeExternalErrorMessage(message: string): string {
  return message
    .replace(/https?:\/\/openrouter\.ai\/[^\s"'<>]+/gi, "[redacted-provider-url]")
    .replace(/https?:\/\/[^\s"'<>]*\/keys\/[a-f0-9]+[^\s"'<>]*/gi, "[redacted-key-admin-url]")
    .replace(/\bsk-[a-zA-Z0-9_-]{8,}\b/g, "[redacted-api-key]");
}