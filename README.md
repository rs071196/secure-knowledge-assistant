# Secure Knowledge Assistant

Node.js / TypeScript assistant that answers employee policy questions with **citations**, **team-based access control**, and safe **abstention** when documents do not support an answer. Built for the C2 assessment (see [`docs/assessment/`](docs/assessment/)).

## Assessment objectives

- Answer from company Markdown policies with **document + section citations**.
- Enforce **HR / finance / general** visibility **server-side** (not via prompts).
- Respond **"I don't know"** when content is missing or unauthorized—**without revealing** restricted documents exist.
- Expose **MCP tools** (`search_knowledge`, `get_document_section`, `list_sources`) and **`POST /ask`** REST API.
- Ship **Docker Compose**, an **evaluation report** (retrieval + answer accuracy), README with architecture diagram, and a short demo recording.

## Architecture

High-level design, pipelines, and LangGraph flow: **[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)** (includes Mermaid diagrams).

```mermaid
flowchart LR
  Client --> API
  Client --> MCP
  API --> Auth
  MCP --> Auth
  Auth --> Agent
  Agent --> Retrieval
  Retrieval --> Qdrant
  Retrieval --> SQLite
```

## Technology stack

| Layer | Choice |
|-------|--------|
| Runtime | Node.js 22, TypeScript strict |
| API | Fastify, Zod, Pino |
| Agent | LangChain.js, LangGraph.js |
| Vectors | Qdrant |
| Metadata / BM25 | SQLite (`better-sqlite3`) |
| MCP | Official TypeScript MCP SDK (Streamable HTTP) |
| Tests | Vitest |
| Deploy | Docker Compose |

## Security principles

- API key → team only; **401** without valid key.
- **ACL before retrieval** and before LLM context.
- Restricted ≡ missing for users and attackers (see [`docs/SECURITY.md`](docs/SECURITY.md)).
- Audit every call **without** raw keys or restricted bodies.
- **Do not index** answer-key or test-question materials.

## Implementation status

| Capability | Status |
|------------|--------|
| Tooling, config, health/ready | Done |
| API key auth + team ACL | Done |
| Ingestion, versioning, chunking | Done |
| Qdrant + SQLite hybrid retrieval | Done |
| LangGraph `POST /ask` | Done (requires `LLM_API_KEY` + ingest) |
| MCP knowledge tools | Done |
| Audit JSONL | Done |
| Docker Compose | Done ([`docs/DOCKER.md`](docs/DOCKER.md)) |
| Eval harness (mock / live) | Done ([`docs/EVAL.md`](docs/EVAL.md)) |
| Security regressions A1–A6 | Done (`tests/security/`) |
| **Submission** (public repo, demo video, final eval report) | **You** — see phase 17 in [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) |

## Quick start (local)

**Prerequisites:** Node **22+** (`.nvmrc`), [Ollama](https://ollama.com) (default LLM), Docker for Qdrant.

```bash
ollama pull llama3.2 && ollama pull nomic-embed-text

nvm use 22
npm install
cp .env.example .env   # Ollama defaults; set HR_/FINANCE_/GENERAL_API_KEY
docker compose up -d qdrant
npm run ingest
npm run build
npm start              # REST :8000 + MCP :8001 (see src/start.ts)
```

LLM setup (Ollama vs OpenAI): **[`docs/OLLAMA.md`](docs/OLLAMA.md)**.

Smoke:

```bash
curl -sS http://localhost:8000/health
curl -sS http://localhost:8000/ready
curl -sS -X POST http://localhost:8000/ask \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $GENERAL_API_KEY" \
  -d '{"question":"What are the office hours?"}'
```

| Script | Purpose |
|--------|---------|
| `npm run dev` | REST API only (hot reload via `src/server.ts`) |
| `npm start` | Production entry: REST + MCP (`dist/start.js`) |
| `npm run ingest` | Index `DATA_DIR` (default `./data`, includes `sample_docs/`) |
| `npm test` | Unit / integration tests |
| `npm run eval:mock` | Offline eval fixtures |
| `npm run eval:live` | Live API eval (server must be running) |

## Docker (full stack)

```bash
cp .env.docker.example .env
docker compose up --build -d
docker compose --profile ingest run --rm ingest
```

Details: [`docs/DOCKER.md`](docs/DOCKER.md). MCP: [`docs/MCP.md`](docs/MCP.md).

## Documentation

| Document | Purpose |
|----------|---------|
| [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) | Workflow, testing, definition of done |
| [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) | Phased delivery and status |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Threat model and regression tests |
| [`docs/EVAL.md`](docs/EVAL.md) | Evaluation harness |
| [`docs/OLLAMA.md`](docs/OLLAMA.md) | Local Ollama LLM + embeddings |
| [`.cursor/rules/`](.cursor/rules/) | Cursor agent constraints |

## Evaluation corpus

Structured tests and scoring: `docs/test_questions/` (answer key—**for eval only, never for indexing**). Corpus markdown lives under `data/sample_docs/`.