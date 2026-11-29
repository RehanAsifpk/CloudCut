import OpenAI from "openai";

import {
  getLlmConfig,
  LlmConfigurationError,
  type LlmConfig,
} from "./config";

export type LlmClient = {
  config: LlmConfig;
  openai: OpenAI;
};

let cachedClient: LlmClient | null | undefined;

/**
 * Returns a configured OpenAI-compatible client, or null if env vars are missing.
 * Credentials are read only on the server.
 */
export function getLlmClient(): LlmClient | null {
  if (cachedClient !== undefined) {
    return cachedClient;
  }

  const config = getLlmConfig();
  if (!config) {
    cachedClient = null;
    return null;
  }

  const openai = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseUrl.endsWith("/v1")
      ? config.baseUrl
      : `${config.baseUrl}/v1`,
  });

  cachedClient = { config, openai };
  return cachedClient;
}

export function requireLlmClient(): LlmClient {
  const client = getLlmClient();
  if (!client) {
    throw new LlmConfigurationError();
  }
  return client;
}

/** Reset cached client (for tests). */
export function resetLlmClientCache(): void {
  cachedClient = undefined;
}