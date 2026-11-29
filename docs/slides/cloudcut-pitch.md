---
marp: true
title: CloudCut
description: Multi-agent AWS/Azure architecture review — SSI Agent-A-Thon 2026
theme: default
paginate: true
size: 16:9
style: |
  @import url('https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;1,9..40,400&display=swap');
  section {
    font-family: 'DM Sans', system-ui, sans-serif;
    background: linear-gradient(165deg, #f8fafc 0%, #eef2f7 55%, #e8eef5 100%);
    color: #0f172a;
    padding: 48px 56px;
  }
  section.title {
    background: linear-gradient(145deg, #062a4d 0%, #0b3d6d 45%, #0e4a82 100%);
    color: #f8fafc;
  }
  section.title h1 { color: #fff; font-size: 2.6em; letter-spacing: -0.02em; }
  section.title p { color: #cbd5e1; font-size: 1.15em; }
  section.accent {
    background: linear-gradient(160deg, #fffbeb 0%, #f8fafc 40%, #f1f5f9 100%);
    border-left: 6px solid #d97706;
  }
  h1, h2 { color: #0b3d6d; font-weight: 700; letter-spacing: -0.02em; }
  h2 { font-size: 1.55em; margin-bottom: 0.35em; }
  strong { color: #0b3d6d; }
  ul { line-height: 1.55; }
  li { margin: 0.35em 0; }
  .muted { color: #64748b; font-size: 0.92em; }
  .badge {
    display: inline-block;
    background: #0b3d6d;
    color: #fff;
    padding: 0.2em 0.65em;
    border-radius: 6px;
    font-size: 0.75em;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; }
  .card {
    background: #fff;
    border: 1px solid #e2e8f0;
    border-radius: 12px;
    padding: 1.1em 1.25em;
    box-shadow: 0 1px 3px rgb(15 23 42 / 0.06);
  }
  footer, header { color: #94a3b8; font-size: 0.65em; }
  section.title footer, section.title header { color: #64748b; }
---

<!-- _class: title -->

<span class="badge">SSI Agent-A-Thon 2026</span>

# CloudCut

**Compare AWS and Azure architectures from one project brief.**

Multi-agent review board · catalogue-backed costs · live 3D orchestration

<p class="muted">Design-time guidance — not a binding quote or compliance sign-off</p>

---

## The problem

Teams need a **defensible first pass** before deep Well-Architected work:

- Same workload, **two clouds** — hard to compare apples to apples  
- **Cost** figures from chatbots are often invented  
- **No audit trail** of who “reviewed” what  

**Who it's for:** pre-sales, architects, and delivery teams scoping AWS, Azure, or both.

---

## What we built

One Next.js app on **Vercel** — **no database**.

| You submit | You get |
|------------|---------|
| Plain-language **brief** | Structured **requirements** |
| Optional budget & regions | **AWS + Azure variants** with real service names |
| | **Monthly cost bands** from pricing **tools** |
| | Performance / security / reliability **findings** |
| | **Ranked recommendation** + export JSON/Markdown |

---

## Eleven agents, one orchestrator

**Discovery & design**

Requirements Analyst → Solution Architect → AWS / Azure Designers

**Economics & quality**

Cost Estimator (tools only) → Review lenses → Optimization **Critic**

**Delivery**

Report Composer · event-driven **Orchestrator**

Each step = one **`POST /api/review/step`** call (chunked, Fluid **300s**).

---

<!-- _class: accent -->

## Standout: designer feedback loop

Reviews are not a one-way script.

1. **Critic** (or review findings) can trigger **`design_revision`**  
2. **Designers rework** targeted variants  
3. **Re-cost** → **re-review** → critic again (≤2 rounds)  
4. Optional **catalogue patch** (`revision_round`)  
5. **Report** when quality gate passes  

Visible on homepage `/architecture` and in the live campus handoffs.

---

## See orchestration, don't imagine it

<div class="cols">
<div>

**3D campus** (WebGL)

- Buildings = agent departments  
- Avatars walk handoffs in real time  
- Overlays: costs, variants, findings  

**Simple layout** for slow devices

</div>
<div>

**Session log**

- Handoffs, tool calls, critic messages  
- Same `events[]` as API response  
- Replay on completed review  

</div>
</div>

---

## Pricing integrity

The **Cost Estimator** agent:

- **Must** call in-repo tools (`price_variant`, etc.)  
- **Cannot** invent dollar amounts in prose  
- Uses bundled **AWS / Azure** rate snapshots  

Deterministic formulas + Zod validation on every agent JSON output.

---

## Runtime architecture

```mermaid
flowchart TB
  subgraph client [Browser]
    UI[Workspace]
    ST[state JSON]
    CAM[3D campus]
  end
  subgraph vercel [Vercel]
    API["/api/review/step"]
    ORCH[executeReviewWorkflowStep]
  end
  subgraph back [Gateway]
    LLM[LiteLLM]
    TOOLS[Pricing catalogues]
  end
  UI --> API --> ORCH
  ORCH --> LLM
  ORCH --> TOOLS
  ORCH --> CAM
```

---

## Production tuning (optional env)

| Variable | Effect |
|----------|--------|
| `LLM_MAX_CONCURRENCY` | Parallel lenses & dual-cloud design |
| `REVIEW_CHUNK_MODE=all` | 3 review lenses in one step |
| `DESIGN_CHUNK_MODE=all` | AWS + Azure design in one step |

**Fluid Compute ON** · `GET /api/health` for config snapshot

Typical full review: **~7–12 min** (model & brief dependent)

---

## Try it

| | |
|---|---|
| **Home** | `/` |
| **Workspace** | `/app` |
| **Architecture** | `/architecture` |
| **Deep doc** | `docs/agents-architecture.md` |

**GitHub:** [RehanAsifpk/CloudCut](https://github.com/RehanAsifpk/CloudCut)

**138+ Vitest** tests · `npm run build` · Vercel Hobby deployment

---

<!-- _class: title -->

# Thank you

**Questions?** Run a review at **`/app`** or read **`docs/agents-architecture.md`**.

<p class="muted">SSI · Agent-A-Thon 2026 · CloudCut</p>