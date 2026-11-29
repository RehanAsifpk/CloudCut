import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";

import { requireLlmClient } from "./create-client";
import { isRetryableLlmError, sleep, withLlmSlot } from "./request-slot";

export type ToolExecutor = (
  name: string,
  args: Record<string, unknown>,
) => unknown;

export type ToolCallObserver = (info: {
  toolName: string;
  arguments: Record<string, unknown>;
  result: unknown;
  resultSummary: string;
}) => void;

function summarizeToolResult(result: unknown): string {
  if (result && typeof result === "object" && "error" in result) {
    return String((result as { error: string }).error);
  }
  if (result && typeof result === "object" && "totalMonthlyExpectedUsd" in result) {
    return `expected $${(result as { totalMonthlyExpectedUsd: number }).totalMonthlyExpectedUsd}/mo`;
  }
  if (result && typeof result === "object" && "withinBudget" in result) {
    const r = result as { withinBudget: boolean | null; message?: string };
    return r.message ?? String(r.withinBudget);
  }
  const text = JSON.stringify(result);
  return text.length > 180 ? `${text.slice(0, 177)}...` : text;
}

export type RunAgentToolsOptions = {
  system: string;
  user: string;
  tools: ChatCompletionTool[];
  executeTool: ToolExecutor;
  onToolCall?: ToolCallObserver;
  maxSteps?: number;
  temperature?: number;
  label?: string;
};

export type RunAgentToolsResult = {
  finalMessage: string;
  steps: number;
};

export async function runAgentTools(
  options: RunAgentToolsOptions,
): Promise<RunAgentToolsResult> {
  const { openai, config } = requireLlmClient();
  const maxSteps = options.maxSteps ?? 14;
  const temperature = options.temperature ?? 0.1;
  const messages: ChatCompletionMessageParam[] = [
    { role: "system", content: options.system },
    { role: "user", content: options.user },
  ];

  let steps = 0;
  let finalMessage = "";

  while (steps < maxSteps) {
    steps += 1;
    const response = await withLlmSlot(async () => {
      try {
        return await openai.chat.completions.create({
          model: config.model,
          temperature,
          max_tokens: 4_096,
          tools: options.tools,
          tool_choice: "auto",
          messages,
        });
      } catch (error) {
        if (isRetryableLlmError(error)) {
          await sleep(1200);
          return openai.chat.completions.create({
            model: config.model,
            temperature,
            max_tokens: 4_096,
            tools: options.tools,
            tool_choice: "auto",
            messages,
          });
        }
        throw error;
      }
    });

    const choice = response.choices[0]?.message;
    if (!choice) {
      throw new Error(
        `Empty agent response${options.label ? ` (${options.label})` : ""}`,
      );
    }

    messages.push(choice as ChatCompletionMessageParam);

    const toolCalls = choice.tool_calls;
    if (!toolCalls?.length) {
      finalMessage = choice.content ?? "";
      break;
    }

    for (const call of toolCalls) {
      if (call.type !== "function") {
        continue;
      }
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(call.function.arguments || "{}") as Record<
          string,
          unknown
        >;
      } catch {
        parsed = {};
      }
      const result = options.executeTool(call.function.name, parsed);
      const resultSummary = summarizeToolResult(result);
      options.onToolCall?.({
        toolName: call.function.name,
        arguments: parsed,
        result,
        resultSummary,
      });
      messages.push({
        role: "tool",
        tool_call_id: call.id,
        content: JSON.stringify(result),
      });
    }
  }

  return { finalMessage, steps };
}