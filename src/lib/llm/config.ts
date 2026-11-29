/**
 * Server-side LLM configuration. Uses hackathon LITELLM_* vars when set;
 * falls back to LLM_* for local OpenRouter development.
 */
export type LlmConfig = {
  baseUrl: string;
  apiKey: string;
  model: string;
  /** Human-readable label for health checks and logs (never a secret). */
  providerLabel: "litellm" | "openrouter" | "custom";
};

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function inferProviderLabel(baseUrl: string): LlmConfig["providerLabel"] {
  const lower = baseUrl.toLowerCase();
  if (lower.includes("openrouter.ai")) {
    return "openrouter";
  }
  if (lower.includes("litellm") || process.env.LITELLM_BASE_URL) {
    return "litellm";
  }
  return "custom";
}

export function getLlmConfig(): LlmConfig | null {
  const baseUrlRaw =
    process.env.LITELLM_BASE_URL ?? process.env.LLM_BASE_URL ?? "";
  const apiKey =
    process.env.LITELLM_API_KEY ?? process.env.LLM_API_KEY ?? "";
  const model = process.env.LITELLM_MODEL ?? process.env.LLM_MODEL ?? "";

  if (!baseUrlRaw.trim() || !apiKey.trim() || !model.trim()) {
    return null;
  }

  const baseUrl = trimTrailingSlash(baseUrlRaw.trim());

  return {
    baseUrl,
    apiKey: apiKey.trim(),
    model: model.trim(),
    providerLabel: inferProviderLabel(baseUrl),
  };
}

export function requireLlmConfig(): LlmConfig {
  const config = getLlmConfig();
  if (!config) {
    throw new LlmConfigurationError(
      "LLM is not configured. Set LITELLM_BASE_URL, LITELLM_API_KEY, and LITELLM_MODEL " +
        "(or LLM_BASE_URL, LLM_API_KEY, LLM_MODEL for OpenRouter).",
    );
  }
  return config;
}

export class LlmConfigurationError extends Error {
  readonly name = "LlmConfigurationError";
}