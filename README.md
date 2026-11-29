# CloudCut

AI cloud architecture review board for the SSI Agent-A-Thon 2026. One Next.js app on Vercel, no external database.

## Phase 4 (current)

- React Three Fiber campus — **Kenney CC0 GLB** city (`public/models/campus/kenney/`), roads, vehicles; low-poly agents + event-driven movement
- Asset map: `src/campus/kenney-models.ts` (per-department building models)
- Avatars and status derive from workflow `events` (`derive-avatar-states.ts`, `locomotion.ts`); replay on completed review
- Agent details panel (right column); header toggle **2D campus** when WebGL is unavailable or for testing

3D buildings by [Kenney](https://kenney.nl/assets/city-kit-commercial) (CC0), bundled for Vercel static hosting.

## Phase 3 (done)

- SaaS homepage at `/` (sample architecture + pricing methodology); workspace at `/app` with **3D/Simple**, raw intake, **live handoff stream**, catalogue cost tools
- Report tabs: Overview, Architecture, Cost, Reviews & Risks, Assumptions, Implementation Plan
- Download JSON / Markdown; `sessionStorage` restores last completed report in the same tab

## Phase 2 (done)

- Multi-agent workflow in `src/orchestration/run-review.ts` (no 3D dependency)
- Agent roles in `src/agents/*` with JSON schema validation + one repair attempt
- AWS/Azure catalogues, deterministic pricing (`src/pricing/*`)
- `POST /api/review` — returns ordered `events` + `report` (or clarification questions)

## Phase 1 (done)

- Strict TypeScript + Zod contracts (`src/schemas`, `src/types`)
- Server-side LLM client (OpenAI-compatible): LiteLLM at the event, OpenRouter locally
- `GET /api/health` — configuration status without secrets

## Setup

```bash
cd cloudcut
npm install
cp .env.example .env.local
```

### OpenRouter (before the event)

```env
LLM_BASE_URL=https://openrouter.ai/api/v1
LLM_API_KEY=your_key
LLM_MODEL=openai/gpt-4o-mini
```

### SSI LiteLLM (event)

```env
LITELLM_BASE_URL=
LITELLM_API_KEY=
LITELLM_MODEL=
```

When `LITELLM_*` is set, it takes precedence over `LLM_*`.

For OpenRouter, set `LLM_MAX_CONCURRENCY=1` in `.env.local` to avoid 402 in-flight credit errors during multi-agent reviews.

Each workflow step shares the same wall clock locally and on Vercel (**285s** default, `REVIEW_STEP_BUDGET_MS` to override). API routes set `maxDuration = 300` and `vercel.json` sets `"fluid": true` so Hobby gets the **5-minute** limit (not legacy **60s**). On Vercel: **Settings → Functions → Fluid Compute ON**, redeploy, then confirm a fresh deployment (not an old one). Reviews run **one LLM lens per `/api/review/step`** so each call fits under 60s even without Fluid. If a step fails with `STEP_TIME_BUDGET_EXCEEDED`, retry with the returned `state`.

## Commands

| Command        | Purpose              |
|----------------|----------------------|
| `npm run dev`  | Local dev server — open http://localhost:3000 |
| `npm run build`| Production build     |
| `npm run lint` | ESLint               |
| `npm test`     | Vitest (schemas/LLM) |

## Health check

```bash
curl http://localhost:3000/api/health
```

## Production workflow (Vercel)

The UI runs reviews as **chunked steps**: `POST /api/review/step` with `{ request, state }`. The browser keeps `state` between calls (no database). Each step is a separate serverless function (up to **300s** `maxDuration` on Hobby). Steps: requirements → logical → design per provider → finalize → cost → reviews → critic → optional revision rounds → compose.

For a full review in one HTTP call (local bench), use `POST /api/review` or `/api/review/stream`.

## Start a review (requires LLM env)

```bash
curl -X POST http://localhost:3000/api/review \
  -H "Content-Type: application/json" \
  -d "{\"projectDescription\":\"Job processing API with queue, workers, PostgreSQL, and email alerts. 5000 job runs per month, 10000 MAU, US region, $300/mo budget.\",\"providers\":[\"aws\",\"azure\"],\"constraints\":{\"monthlyBudgetUsd\":300,\"preferredRegions\":[\"us-east-1\",\"eastus\"],\"complianceRequirements\":[]},\"skipClarification\":true}"
```

Response includes `events[]` (drives the 3D campus) and `report` when `status` is `completed`.
If `status` is `needs_clarification`, resubmit with `clarificationAnswers` or `skipClarification: true`.

## Project layout

See `CloudCut_Cursor_Handoff_Specification.md` in the parent folder for the full product spec and later phases.