# CloudCut

**SSI Agent-A-Thon 2026** — multi-agent architecture review board for **AWS** and **Azure**. One project brief becomes comparable variants, catalogue-backed cost bands, specialist reviews, critic-driven **designer rework**, and a ranked recommendation. One **Next.js** app on **Vercel**, no external database.

| Surface | URL |
|---------|-----|
| Homepage | `/` |
| Workspace (3D campus + intake) | `/app` |
| Agents & architecture | `/architecture` |
| Deep-dive doc | [`docs/agents-architecture.md`](docs/agents-architecture.md) |
| **Pitch deck (PPTX)** | [`docs/slides/CloudCut-Pitch.pptx`](docs/slides/CloudCut-Pitch.pptx) |

**Repository:** [github.com/RehanAsifpk/CloudCut](https://github.com/RehanAsifpk/CloudCut)

---

## What makes it different

- **Eleven orchestrated agents** — requirements, logical design, provider designers, cost (tools only), review lenses, optimization critic, report composer.
- **Chunked production API** — `POST /api/review/step` with workflow `state` in the browser; each step is a bounded serverless call (Fluid **300s**).
- **Designer feedback loop** — critic can route to `design_revision`; variants are reworked, re-costed, and re-reviewed before the report.
- **Pricing integrity** — the cost agent must call in-repo pricing tools; dollars are not invented in free text.
- **Visible orchestration** — event stream drives a **3D campus** (WebGL) and handoff panel; **Simple** layout for low-end devices.

Design-time guidance only — not a binding quote or compliance certification.

---

## Quick start (local)

```bash
cd cloudcut
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Workspace: `/app`.

Create `.env.local` with either **LiteLLM** (event) or **OpenRouter** (local dev):

```env
# Event / production (takes precedence when set)
LITELLM_BASE_URL=
LITELLM_API_KEY=
LITELLM_MODEL=

# Local OpenRouter example
# LLM_BASE_URL=https://openrouter.ai/api/v1
# LLM_API_KEY=
# LLM_MODEL=openai/gpt-4o-mini
```

**Optional performance (LiteLLM gateway with headroom):**

```env
LLM_MAX_CONCURRENCY=4
REVIEW_CHUNK_MODE=all
DESIGN_CHUNK_MODE=all
COST_ESTIMATOR_MAX_STEPS=10
```

OpenRouter: keep `LLM_MAX_CONCURRENCY=1` to avoid 402 in-flight limits.

---

## Deploy (Vercel Hobby)

1. Connect the GitHub repo; root directory = `cloudcut` if the monorepo layout applies.
2. **Settings → Functions → Fluid Compute → ON** (required for long agent steps).
3. Set environment variables: `LITELLM_*` (and optional tuning vars above).
4. Redeploy after any env change.
5. Confirm a fresh deployment URL (not an old preview).
6. `GET /api/health` — checks LLM config, `maxConcurrency`, `review.chunkMode`, `design.chunkMode` (no secrets).

`vercel.json` sets `"fluid": true` and `maxDuration: 300` on `app/api/**/*.ts`.

---

## Production review flow

The UI calls **`POST /api/review/step`** in a loop (`lib/chunked-review-client.ts`). The client holds **`state`** between calls.

Typical step sequence:

`requirements` → `logical` → `design_provider` → `cost` → `reviews` → `critic` → (`design_revision` → `cost` → `reviews` → `critic`)\* → optional `revision_round` → `compose`

\* Up to two critic-driven rework cycles.

**Note:** Variant finalize runs at the end of the last design step (no separate HTTP hop). With `DESIGN_CHUNK_MODE=all`, AWS and Azure design in one step when concurrency allows.

**One-shot API** (local bench / integration): `POST /api/review` or `POST /api/review/stream`.

### Time budget

Default per-step wall clock: **285s** (`REVIEW_STEP_BUDGET_MS`). If a step returns `STEP_TIME_BUDGET_EXCEEDED`, retry the **same** request body including `state`.

A full dual-cloud review is often **~8–12 minutes** wall time (many LLM calls). Tunable env vars above and a faster model reduce round-trips and parallelize lenses/designers.

---

## Workspace behavior

- **`/app` opens on setup** with a new session — it does not auto-load a previous completed review.
- If this browser tab still has a saved session, an amber bar offers **Resume previous** or **Dismiss**.
- **`New review`** clears the tab snapshot and starts fresh.

---

## Commands

| Command | Purpose |
|---------|---------|
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm test` | Vitest (138+ tests) |

### Health

```bash
curl http://localhost:3000/api/health
```

### Example review (single HTTP call)

```bash
curl -X POST http://localhost:3000/api/review \
  -H "Content-Type: application/json" \
  -d "{\"projectDescription\":\"Job processing API with queue, workers, PostgreSQL, and email alerts. 5000 job runs per month, 10000 MAU, US region, $300/mo budget.\",\"providers\":[\"aws\",\"azure\"],\"constraints\":{\"monthlyBudgetUsd\":300,\"preferredRegions\":[\"us-east-1\",\"eastus\"],\"complianceRequirements\":[]},\"skipClarification\":true}"
```

Returns `events[]` (campus) and `report` when `status` is `completed`. Use `skipClarification: true` or answer `clarificationQuestions` on follow-up.

---

## Project layout

| Path | Role |
|------|------|
| `app/` | Routes, API (`review`, `review/step`, `health`) |
| `components/` | Workspace, campus, marketing, report UI |
| `src/orchestration/` | Step machine (`execute-review-workflow-step.ts`) |
| `src/agents/` | Agent implementations |
| `src/pricing/` | AWS/Azure catalogues and tools |
| `src/campus/` | 3D campus, locomotion, events |
| `docs/agents-architecture.md` | Mermaid diagrams + step table |
| `tests/` | Vitest suites |

3D building assets: [Kenney City Kit Commercial](https://kenney.nl/assets/city-kit-commercial) (CC0), under `public/models/campus/kenney/`.

---

## License & attribution

Built for SSI Agent-A-Thon 2026. Kenney assets CC0 as noted above.