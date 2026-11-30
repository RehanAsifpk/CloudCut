import type { ZodType } from "zod";
import OpenAI from "openai";

import { sanitizeExternalErrorMessage } from "@/src/lib/guardrails/sanitize-external-error";

import { requireLlmClient } from "./create-client";
import { isRetryableLlmError, sleep, withLlmSlot } from "./request-slot";

export type CompleteJsonOptions<T> = {
  schema: ZodType<T>;
  system: string;
  user: string;
  temperature?: number;
  maxTokens?: number;
  label?: string;
};

export type CompleteJsonResult<T> = {
  data: T;
  repairAttempted: boolean;
  raw: string;
};

const DEFAULT_MAX_TOKENS = 8_192;

export async function completeJson<T>(
  options: CompleteJsonOptions<T>,
): Promise<CompleteJsonResult<T>> {
  const { openai, config } = requireLlmClient();
  const temperature = options.temperature ?? 0.2;
  const maxTokens = options.maxTokens ?? DEFAULT_MAX_TOKENS;

  const callOnce = async (userContent: string): Promise<string> =>
    withLlmSlot(async () => {
      const response = await openai.chat.completions.create({
        model: config.model,
        temperature,
        max_tokens: maxTokens,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: options.system },
          { role: "user", content: userContent },
        ],
      });
      const content = response.choices[0]?.message?.content;
      if (!content) {
        throw new Error(`Empty LLM response${options.label ? ` (${options.label})` : ""}`);
      }
      return content;
    });

  const call = async (userContent: string): Promise<string> => {
    const maxAttempts = 5;
    let lastError: unknown;

    for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
      try {
        return await callOnce(userContent);
      } catch (error) {
        lastError = error;
        if (!isRetryableLlmError(error) || attempt === maxAttempts - 1) {
          if (error instanceof OpenAI.APIError) {
            const safe = sanitizeExternalErrorMessage(
              `${error.status} ${error.message ?? "LLM request failed"}`,
            );
            throw new Error(safe);
          }
          throw error;
        }
        await sleep(1500 * (attempt + 1));
      }
    }

    throw lastError instanceof Error ? lastError : new Error("LLM request failed");
  };

  const parse = (raw: string): T => {
    const json: unknown = JSON.parse(raw);
    const result = options.schema.safeParse(json);
    if (!result.success) {
      throw new Error(
        `Schema validation failed${options.label ? ` (${options.label})` : ""}: ${result.error.message}`,
      );
    }
    return result.data;
  };

  let repairAttempted = false;
  let raw = await call(options.user);

  try {
    return { data: parse(raw), repairAttempted, raw };
  } catch (firstError) {
    repairAttempted = true;
    const validationDetail =
      firstError instanceof Error ? firstError.message : String(firstError);
    const repairUser = `${options.user}

The previous response was invalid JSON or failed schema validation.
Return ONLY a corrected JSON object that satisfies the schema. No markdown.

VALIDATION_ERRORS:
${validationDetail}

Previous response:
${raw.slice(0, 6_000)}`;
    raw = await call(repairUser);
    return { data: parse(raw), repairAttempted, raw };
  }
}