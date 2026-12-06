# QREE-X ∞ — Spatial Agent OS

Operational TypeScript-first **Spatial Agent Operating System** combining a 3D XR interactive command lab (**XR Blocks + Three.js**), a 5-stage server-side multi-model kernel (**Express 5 + Gemini / optional OpenAI cross-vendor critic**), hardened process-isolated JavaScript execution, and **Phase 1 Core Foundation** subsystems for zero-trust security, provenance, and verification.

> **Engineering principle:** No AI system is infallible. QREE-X ∞ is designed so its limits are explicit, failures are detectable, tool execution is capability-gated, and operational claims remain `NOT_PROVEN` until backed by verifiable evidence and SHA-256 digests.

---

## Current Status (`v0.8.0` — Phase 0 & Phase 1 Complete)

See the full forensic baseline report and verified metrics in [`docs/BASELINE_AUDIT.md`](./docs/BASELINE_AUDIT.md) and the base-commit SHA-256 manifest in [`docs/baseline-manifest-7df1239.json`](./docs/baseline-manifest-7df1239.json).

### 12-Layer Target Architecture (`L0`–`L11`)

| Layer | Name | Status | Implementation |
| --- | --- | --- | --- |
| **L0** | Identity Core | `LIVE` | `src/server/core/identityCore.ts` (tenants, sessions, roles, optional constant-time Bearer auth) |
| **L1** | Cognitive Core | `LIVE` | `src/server/qreeKernel.ts`, `src/server/core/realityGate.ts` |
| **L2** | Agent Fabric | `FOUNDATION` | `src/server/core/agentGenome.ts` (12 SHA-256 sealed non-spawning agent genomes) |
| **L3** | Workflow Engine | `FOUNDATION` | Goal-to-DAG compiler, HITL pause/resume, checkpoints, `src/server/core/replayStore.ts` |
| **L4** | Model Intelligence | `LIVE` | `src/server/geminiClients.ts` (policy routing, retry backoff, cross-model failover) |
| **L5** | Memory Fabric | `FOUNDATION` | `src/server/memoryStore.ts` (7 memory types + `FAILURE`, atomic writes, dedup, TTL, anti-hallucination guard) |
| **L6** | Spatial Intelligence | `FOUNDATION` | `src/scene/*` (XR Blocks + Three.js 3D command lab; CesiumJS/PostGIS in Phase 3) |
| **L7** | Tool Fabric | `FOUNDATION` | `src/server/core/toolRegistry.ts`, `src/server/sandboxRunner.ts` (MCP-ready descriptors) |
| **L8** | AEGIS Security | `LIVE` | `src/server/core/aegisPolicy.ts` (RBAC, injection scan, rate limit, kill-switch, hash-chained audit log) |
| **L9** | Knowledge Fabric | `FOUNDATION` | `src/server/core/evidenceGraph.ts` (full RAG/KG in Phase 2) |
| **L10** | Quality Intelligence | `LIVE` | `src/server/evalRunner.ts`, `src/server/core/adaptiveQuality.ts`, `src/server/core/realityGate.ts` |
| **L11** | Observability & Replay | `FOUNDATION` | `src/server/core/eventBus.ts`, `src/server/core/replayStore.ts` (OTel export in Phase 4) |

### Proprietary Subsystems Implemented
- **QREE Evidence Graph** — Directed SHA-256 graph linking `GOAL → POLICY_DECISION → DECISION → SOURCE / TOOL_EXECUTION → CLAIM → VERIFICATION → ARTIFACT`, with tamper detection.
- **QREE Reality Gate** — Deterministic claim gate returning `PROVEN`, `PARTIALLY_PROVEN`, `NOT_PROVEN`, or `FAILED_VERIFICATION`. Blocks unbacked claims and simulation-only outputs from ever reaching `PROVEN`.
- **QREE Agent Genome** — Declarative, SHA-256 sealed definitions for all 12 specialized agents (`01 Research` through `12 Documentation`) with budgets, allowed tools, and `canSpawnSubAgents: false`.
- **QREE Cognitive Replay** — Durable atomic JSON artifacts in `.qree-runtime/runs/` recording ordered cognitive events, checkpoints, and evidence bundles.
- **QREE Adaptive Quality Engine** — Escalates verification/HITL strictness (`STANDARD` → `ELEVATED` → `STRICT`) based on recent failures and calculates the transparent 100-point rubric scorecard.

---

## Security Model (AEGIS + Hardened Sandbox)

Agent-generated JavaScript runs inside an **ephemeral child Node.js 22 process** spawned with:
- `--permission` (zero filesystem read/write, zero child_process, zero worker threads)
- `--disallow-code-generation-from-strings` (blocks `eval` and `Function` / `.constructor` bypasses at the V8 level)
- `--max-old-space-size=64` (heap limit)
- `env: {}` (no API keys or host environment variables exist inside child process memory)
- Null-prototype `node:vm` context with **zero host intrinsics or host functions** exposed
- Wall-clock timeout with `SIGKILL` termination

---

## Quick Start

**Requirements:** Node.js `>= 22.18` (native TypeScript type-stripping + `--permission` flag).

```bash
npm install --no-package-lock
cp .env.example .env
# Optional: set GEMINI_API_KEY (and optionally OPENAI_API_KEY, QREE_AUTH_TOKEN)

npm run dev       # Express API + Vite dev middleware on http://0.0.0.0:3000
npm run verify    # tsc --noEmit && vitest run && vite build
npm run build     # Production client bundle into dist/
npm start         # Serve API + built dist/ on http://0.0.0.0:3000
```

> Without `GEMINI_API_KEY`, the 3D XR lab, architecture explorer, Reality Gate verifier, AEGIS audit/emergency-stop endpoints, and the **11-probe deterministic verification suite** all work out of the box with zero mocked LLM responses.

---

## API Endpoints

| Method | Path | Capability | Description |
| --- | --- | --- | --- |
| `GET` | `/api/qree/health` | Public | Kernel health, version, layer/agent/tool counts, sandbox engine, memory & run counts |
| `GET` | `/api/qree/architecture` | Authenticated* | Full 12 OS layers (`L0`–`L11`), 12 Agent Genomes, and Tool Registry descriptors |
| `POST` | `/api/qree/run` | `run:execute` | Stream live 5-stage SSE pipeline execution (Zod-validated, rate-limited, abort-safe) |
| `GET` | `/api/qree/runs` | `run:read` | List tenant-scoped active and persisted runs |
| `GET` | `/api/qree/runs/:runId/evidence` | `run:read` | Retrieve Evidence Graph snapshot, Reality Gate report, and SHA-256 hash |
| `GET` | `/api/qree/runs/:runId/replay` | `run:read` | Retrieve full Cognitive Replay timeline bundle |
| `POST` | `/api/qree/runs/:runId/hitl` | `hitl:approve` | Submit audited Human-in-the-Loop approval or rejection |
| `GET` | `/api/qree/memory` | `memory:read` | List tenant-scoped memory records (`?kind=...&limit=...`) |
| `POST` | `/api/qree/reality-gate/verify` | `reality_gate:verify` | Standalone Reality Gate verification (`PROVEN` / `PARTIALLY_PROVEN` / `NOT_PROVEN` / `FAILED_VERIFICATION`) |
| `POST` | `/api/qree/eval/deterministic` | `eval:execute` | Run real 11-probe zero-API-key security & verification suite + 100-point scorecard |
| `POST` | `/api/qree/eval/regression` | `eval:execute` | Run live Gemini 4-probe regression suite (`?mode=deterministic` also supported) |
| `GET` | `/api/qree/audit` | `audit:read` | Query hash-chained AEGIS audit log and verify chain integrity |
| `GET` | `/api/qree/events` | `audit:read` | Read recent typed Event Bus entries |
| `POST` | `/api/qree/aegis/emergency-stop` | `aegis:emergency_stop` | Enable or clear global execution kill-switch (`admin` role) |

*\*When `QREE_AUTH_TOKEN` is set, all non-health `/api/qree/*` endpoints require `Authorization: Bearer <token>`. When unset, scoped local-session identity headers (`X-QREE-Tenant`, `X-QREE-Actor`, `X-QREE-Session`, `X-QREE-Role`) are accepted safely.*

---

## Roadmap

- **Phase 0 — Baseline & Forensics:** Complete (`docs/BASELINE_AUDIT.md`, SHA-256 manifest)
- **Phase 1 — Core Foundation:** Complete (L0 Identity, Event Bus, Tool Registry, AEGIS, Hardened Sandbox, Evidence Graph, Reality Gate, Agent Genome, Cognitive Replay, Adaptive Quality, Zod, Vitest, CI)
- **Phase 2 — Intelligence Fabric:** `@langchain/langgraph`, `@modelcontextprotocol/sdk`, A2A, PostgreSQL/`pgvector` or Qdrant
- **Phase 3 — Spatial Intelligence:** CesiumJS, 3D Tiles, CRS management, PostGIS, 12-layer XR visualization
- **Phase 4 — AEGIS & Reliability:** OPA policies, OpenTelemetry export, MicroVM egress isolation, Temporal evaluation
- **Phase 5 — Quality & Verification:** Promptfoo red-teaming, performance/chaos testing, live cross-vendor audits
- **Phase 6 — Release Candidate:** SBOM, signed artifacts, rollback runbooks
