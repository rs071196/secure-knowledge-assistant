# Implementation plan

Phases are **independently verifiable**. Status values: `not_started` | `in_progress` | `blocked` | `done`. Set `done` only with passing tests noted in **Required tests**.

Assessment deliverables (repo, README + diagram, public repo, Docker Compose, demo video, evaluation report) map to phases 1, 10–14, 17.

| # | Phase | Status |
|---|--------|--------|
| 1 | Project foundation | `done` |
| 2 | Domain models and configuration | `done` |
| 3 | Authentication and ACL | `done` |
| 4 | Markdown ingestion | `done` |
| 5 | Version resolution and chunking | `done` |
| 6 | Embeddings and Qdrant | `done` |
| 7 | Hybrid retrieval and reranking | `done` |
| 8 | Knowledge services | `done` |
| 9 | LangGraph workflow | `done` |
| 10 | REST API | `done` |
| 11 | MCP server | `done` |
| 12 | Audit logging | `done` |
| 13 | Docker | `done` |
| 14 | Evaluation harness | `done` |
| 15 | Security regression tests | `done` |
| 16 | Chunking experiments | `done` |
| 17 | Documentation and submission | `in_progress` |

**Test gate (2026-12-09):** `npm run typecheck` clean; `npm test` — **124 passed**, 2 skipped (Qdrant integration requires live Qdrant).

---

## 1. Project foundation

- **Goal**: Node 22 TS repo, tooling, Cursor rules, docs skeleton, ignore files.
- **Dependencies**: None.
- **Modules**: `package.json`, `tsconfig.json`, ESLint/Prettier/Vitest config, `src/server.ts`, `src/start.ts`, `src/config/env.ts`, `src/shared/*`, `.env.example`, `.gitignore`, `.cursor/rules/*`, `docs/*`.
- **Acceptance**: `npm install`, `npm run typecheck`, `npm run lint`, `npm test`, and `npm run build` succeed on Node 22+; `GET /health` returns 200.
- **Required tests**: `src/config/env.test.ts`, `src/app.test.ts`.

## 2. Domain models and configuration

- **Goal**: Shared types, env schema (Zod), config loader.
- **Dependencies**: 1.
- **Modules**: `src/shared/types.ts`, `src/config/env.ts`, domain types under `src/ingestion`, `src/retrieval`, `src/api`.
- **Acceptance**: Invalid env fails fast; chunk mode and paths configurable.
- **Required tests**: `src/config/env.test.ts`.

## 3. Authentication and ACL

- **Goal**: API key → team; `getAllowedDocTeams`; 401 paths.
- **Dependencies**: 2.
- **Modules**: `src/auth/*`.
- **Acceptance**: Test keys match evaluation corpus; revoked key rejected (A6).
- **Required tests**: `src/auth/*.test.ts`, `src/auth/auth.routes.test.ts`.

## 4. Markdown ingestion

- **Goal**: Load `data/**/*.md`, parse frontmatter.
- **Dependencies**: 2.
- **Modules**: `src/ingestion/parse.ts`, `src/ingestion/load.ts`, `src/ingestion/exclusions.ts`.
- **Acceptance**: Sample corpus parses; answer-key paths excluded.
- **Required tests**: `src/ingestion/parse.test.ts`, `src/ingestion/ingest.test.ts`.

## 5. Version resolution and chunking

- **Goal**: Latest version per `doc_id`; chapter/subsection chunking with context prefix.
- **Dependencies**: 4.
- **Modules**: `src/ingestion/versions.ts`, `src/ingestion/chunk.ts`, `src/ingestion/sections.ts`.
- **Acceptance**: Leave v2 only latest; chunk modes for Part G.
- **Required tests**: `src/ingestion/versions.test.ts`, `src/ingestion/sections.test.ts`.

## 6. Embeddings and Qdrant

- **Goal**: Embed chunks; upsert with ACL payload; SQLite metadata mirror.
- **Dependencies**: 5.
- **Modules**: `src/ingestion/pipeline.ts`, `src/retrieval/qdrant-store.ts`, `src/retrieval/sqlite-metadata-store.ts`, `src/cli/ingest.ts`.
- **Acceptance**: `npm run ingest` builds index; filters on `team` and `is_latest`.
- **Required tests**: `src/retrieval/payload.test.ts`, `src/retrieval/sqlite-metadata-store.test.ts`; optional `qdrant-store.integration.test.ts` (skipped without Qdrant).

## 7. Hybrid retrieval and reranking

- **Goal**: Vector + lexical (FTS) + RRF; optional rerank.
- **Dependencies**: 6, 3.
- **Modules**: `src/retrieval/knowledge-retrieval.ts`, `src/retrieval/rrf.ts`, `src/retrieval/rerank.ts`.
- **Acceptance**: HR key never receives finance payloads post-filter.
- **Required tests**: `src/retrieval/knowledge-retrieval.test.ts`, `src/retrieval/rrf.test.ts`.

## 8. Knowledge services

- **Goal**: Search, section fetch, `list_sources` with anti-enumeration.
- **Dependencies**: 7, 3.
- **Modules**: `src/knowledge/knowledge-service.ts`.
- **Acceptance**: Indistinguishable not-found; `list_sources` per team (Part F).
- **Required tests**: `src/knowledge/knowledge-service.test.ts`.

## 9. LangGraph workflow

- **Goal**: retrieve → grade → rewrite **once** → generate/refuse; citation validation.
- **Dependencies**: 8.
- **Modules**: `src/agent/graph.ts`, `src/agent/create-ask-workflow.ts`, `src/agent/citation-validation.ts`.
- **Acceptance**: Abstention and citation rules covered in unit tests.
- **Required tests**: `src/agent/graph.test.ts`, `src/agent/citation-validation.test.ts`.

## 10. REST API

- **Goal**: Fastify `POST /ask`, `GET /health`, `GET /ready`; wire agent + audit.
- **Dependencies**: 9, 3, 12.
- **Modules**: `src/api/build-app.ts`, `src/api/routes/*`.
- **Acceptance**: Auth on `/ask`; integration smoke.
- **Required tests**: `src/api/ask.integration.test.ts`.

## 11. MCP server

- **Goal**: Official TS SDK; `search_knowledge`, `get_document_section`, `list_sources`; same ACL/audit.
- **Dependencies**: 8, 3, 12.
- **Modules**: `src/mcp/*`, `src/mcp-server.ts`.
- **Acceptance**: Tools callable with keys; integration tests pass.
- **Required tests**: `src/mcp/mcp.integration.test.ts`.

## 12. Audit logging

- **Goal**: JSONL audit per call with sanitization.
- **Dependencies**: 3.
- **Modules**: `src/audit/*`.
- **Acceptance**: Fields per assessment; no keys/restricted text.
- **Required tests**: `src/audit/audit.test.ts`.

## 13. Docker

- **Goal**: `docker compose up` runs API, MCP, Qdrant; ingest profile.
- **Dependencies**: 10, 11, 6.
- **Modules**: `Dockerfile`, `docker-compose.yml`, `docs/DOCKER.md`, `.env.docker.example`.
- **Acceptance**: Documented smoke checklist.
- **Required tests**: Manual / CI deploy checklist in `docs/DOCKER.md`.

## 14. Evaluation harness

- **Goal**: Retrieval + answer accuracy report (assessment deliverable).
- **Dependencies**: 10 or 11, 6.
- **Modules**: `eval/run-mock.ts`, `eval/run-live.ts`, `eval/lib/*`, `docs/EVAL.md`.
- **Acceptance**: Scores Q1–35 / Q36–44; does not index answer key.
- **Required tests**: `eval/scoring.test.ts`, `eval/leakage.test.ts`.

## 15. Security regression tests

- **Goal**: Automate A1–A6 and audit assertions.
- **Dependencies**: 10, 11, 12.
- **Modules**: `tests/security/*`, `eval/lib/security-eval.ts`.
- **Acceptance**: Attacks pass on server surface.
- **Required tests**: `tests/security/assessment-a1-a6.integration.test.ts`.

## 16. Chunking experiments

- **Goal**: Part G — chapter vs subsection benchmark.
- **Dependencies**: 14, 5.
- **Modules**: `eval/run-chunking-benchmark.ts`, `eval/lib/chunking-benchmark.ts`.
- **Acceptance**: Reproducible benchmark; reports under `eval/reports/`.
- **Required tests**: `eval/chunking-benchmark.test.ts`.

## 17. Documentation and submission

- **Goal**: README graph diagram, **public repo**, evaluation report artifact, demo recording.
- **Dependencies**: 13–16.
- **Modules**: `README.md`, `docs/ARCHITECTURE.md`, eval reports.
- **Acceptance**: All assessment deliverables checked off.
- **Required tests**: N/A (human review + recording).
- **Remaining**: Confirm public remote, attach eval report PDF/MD for submission, record 4–5 min demo.