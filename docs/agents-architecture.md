# CloudCut — Agents & system architecture

CloudCut is a **multi-agent architecture review board** for AWS and Azure. A user submits a plain-language brief; specialized agents produce comparable variants, catalogue-backed cost estimates, review findings, and a ranked recommendation. The live workspace mirrors orchestration on a 3D campus.

## High-level flow

```mermaid
flowchart LR
  U[User brief] --> O[Orchestrator]
  O --> R[Requirements Analyst]
  R --> L[Solution Architect]
  L --> D[Provider Designers]
  D --> V[Variant finalize]
  V --> C[Cost Estimator]
  C --> P[Performance Reviewer]
  C --> S[Security Reviewer]
  P --> X[Optimization Critic]
  S --> X
  X -->|needsRevision| DR[design_revision]
  DR --> D
  D --> C
  C --> P
  C --> S
  X -->|catalogue patch| PATCH[revision_round]
  X --> W[Report Composer]
  W --> REP[Final report]
```

## Runtime architecture

```mermaid
flowchart TB
  subgraph client [Browser]
    UI[Workspace UI]
    ST[Workflow state JSON]
    CAM[3D campus / 2D layout]
  end
  subgraph next [Next.js on Vercel]
    STEP[POST /api/review/step]
    ORCH[executeReviewWorkflowStep]
    EVT[Review event bus]
  end
  subgraph agents [Agents]
    LLM[LiteLLM gateway]
    TOOLS[Pricing tools + catalogues]
  end
  UI -->|step + state| STEP
  STEP --> ORCH
  ORCH --> LLM
  ORCH --> TOOLS
  ORCH --> EVT
  EVT --> CAM
  ST --> UI
```

## Chunked workflow steps

Each row is one server invocation (`maxDuration` up to 300s on Vercel with Fluid compute). The browser keeps `state` between calls.

| Step ID | Primary agents | Output |
|--------|----------------|--------|
| `requirements` | Requirements Analyst | Structured requirements, unknowns |
| `logical` | Solution Architect | Cloud-neutral logical architecture |
| `design_provider` | AWS / Azure Designers | Provider-specific variants (per cloud) |
| `finalize_variants` | Variant Generator | Deduped, merged variants |
| `cost` | Cost Estimator | Tool-derived monthly cost bands |
| `reviews` | Performance, Security, Reliability lenses | Findings per variant |
| `critic` | Optimization Critic | Revision targets |
| `design_revision` | AWS / Azure Designers | Rework variant(s) from findings |
| `cost` → `reviews` | (re-run after designer fixes) | Updated bundles |
| `revision_round` | Catalogue patch engine | Optional structural tweaks (≤2 rounds) |
| `compose` | Report Composer | FinalArchitectureReport |

## Agent roles

| Agent | Responsibility |
|-------|----------------|
| **Orchestrator** | Emits campus events, visits buildings, schedules steps |
| **Requirements Analyst** | Parses brief → requirements model |
| **Solution Architect** | Logical tiers and flows |
| **AWS / Azure Designers** | Map logic to catalogue services |
| **Variant Generator** | Consolidates competing variants |
| **Cost Estimator** | Calls pricing tools; no invented dollars |
| **Performance Reviewer** | Scale, latency, throughput fit |
| **Security & Reliability Reviewer** | Exposure, identity, resilience |
| **Optimization Critic** | Challenges weak choices; triggers revision |
| **Report Composer** | Executive summary, scores, recommendation |

## Pricing integrity

- Catalogues: bundled AWS/Azure rate snapshots in-repo.
- Cost agent must invoke tools (`estimate_variant_cost`, etc.).
- LLM outputs are validated with Zod; modelling reviewers flag bad quantities.

## Deployment (Agent-A-Thon)

- **Host:** Vercel Hobby, `vercel.json` with `"fluid": true`.
- **Secrets:** `LITELLM_BASE_URL`, `LITELLM_API_KEY`, `LITELLM_MODEL` only on the server.
- **State:** No database; workflow state round-trips in the client.

## Repository map

| Path | Role |
|------|------|
| `src/orchestration/execute-review-workflow-step.ts` | Step machine |
| `src/orchestration/review-workflow-runtime.ts` | Events & handoffs |
| `src/agents/*` | Agent implementations |
| `src/pricing/*` | Catalogues & tools |
| `components/campus/*` | 3D campus |
| `app/api/review/step/route.ts` | Chunked API |

---

*SSI Agent-A-Thon 2026 · Design-time guidance only — not a binding quote or compliance certification.*