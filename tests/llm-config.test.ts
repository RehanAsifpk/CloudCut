import { afterEach, describe, expect, it } from "vitest";

import { getLlmConfig } from "@/src/lib/llm/config";
import { resetLlmClientCache } from "@/src/lib/llm/create-client";

const ENV_KEYS = [
  "LITELLM_BASE_URL",
  "LITELLM_API_KEY",
  "LITELLM_MODEL",
  "LLM_BASE_URL",
  "LLM_API_KEY",
  "LLM_MODEL",
] as const;

function clearLlmEnv(): void {
  for (const key of ENV_KEYS) {
    delete process.env[key];
  }
  resetLlmClientCache();
}

describe("getLlmConfig", () => {
  afterEach(() => {
    clearLlmEnv();
  });

  it("returns null when variables are missing", () => {
    clearLlmEnv();
    expect(getLlmConfig()).toBeNull();
  });

  it("prefers LITELLM_* over LLM_*", () => {
    process.env.LITELLM_BASE_URL = "https://litellm.example";
    process.env.LITELLM_API_KEY = "litellm-key";
    process.env.LITELLM_MODEL = "event-model";
    process.env.LLM_BASE_URL = "https://openrouter.ai/api/v1";
    process.env.LLM_API_KEY = "or-key";
    process.env.LLM_MODEL = "openai/gpt-4o-mini";

    const config = getLlmConfig();
    expect(config?.model).toBe("event-model");
    expect(config?.providerLabel).toBe("litellm");
  });

  it("reads OpenRouter-style LLM_* fallback", () => {
    process.env.LLM_BASE_URL = "https://openrouter.ai/api/v1";
    process.env.LLM_API_KEY = "sk-or-test";
    process.env.LLM_MODEL = "anthropic/claude-sonnet-4";

    const config = getLlmConfig();
    expect(config?.providerLabel).toBe("openrouter");
    expect(config?.baseUrl).toBe("https://openrouter.ai/api/v1");
  });
});