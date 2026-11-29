import OpenAI from "openai";

const MAX_CONCURRENCY = Math.max(
  1,
  Number.parseInt(process.env.LLM_MAX_CONCURRENCY ?? "1", 10) || 1,
);

let inFlight = 0;
const waiters: Array<() => void> = [];

function release(): void {
  inFlight = Math.max(0, inFlight - 1);
  const next = waiters.shift();
  if (next) {
    next();
  }
}

async function acquire(): Promise<void> {
  if (inFlight < MAX_CONCURRENCY) {
    inFlight += 1;
    return;
  }
  await new Promise<void>((resolve) => {
    waiters.push(() => {
      inFlight += 1;
      resolve();
    });
  });
}

export function getLlmConcurrencyLimit(): number {
  return MAX_CONCURRENCY;
}

export async function withLlmSlot<T>(fn: () => Promise<T>): Promise<T> {
  await acquire();
  try {
    return await fn();
  } finally {
    release();
  }
}

export async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export function isRetryableLlmError(error: unknown): boolean {
  if (error instanceof OpenAI.APIError) {
    return error.status === 402 || error.status === 429 || error.status === 503;
  }
  const message = error instanceof Error ? error.message : String(error);
  return (
    message.includes("402") ||
    message.includes("429") ||
    message.includes("in-flight requests") ||
    message.includes("rate limit")
  );
}