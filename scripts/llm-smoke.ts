import { existsSync, readFileSync } from "node:fs";

for (const file of [".env.local", ".env"]) {
  if (!existsSync(file)) continue;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]!] === undefined) {
      process.env[m[1]!] = m[2]!.replace(/^["']|["']$/g, "");
    }
  }
}

import { requireLlmClient } from "@/src/lib/llm/create-client";

async function main(): Promise<void> {
  const client = requireLlmClient();
  const r = await client.openai.chat.completions.create({
    model: client.config.model,
    messages: [{ role: "user", content: "Reply with exactly: ok" }],
    max_tokens: 8,
  });
  const reply = (r.choices[0]?.message?.content ?? "").trim();
  console.log(
    JSON.stringify({
      ok: true,
      provider: client.config.providerLabel,
      model: client.config.model,
      reply,
    }),
  );
}

main().catch((e: unknown) => {
  const err = e as { status?: number; message?: string };
  console.log(
    JSON.stringify({
      ok: false,
      message: err.message ?? String(e),
      status: err.status,
    }),
  );
  process.exit(1);
});