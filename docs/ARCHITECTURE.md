# Architecture

Canonical requirements: [`docs/assessment/`](assessment/). Security detail: [`SECURITY.md`](SECURITY.md). Delivery sequence: [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md).

## Overview

A **modular monolith** Node.js service that ingests team-tagged Markdown policies, indexes them in Qdrant (vectors) and SQLite (section metadata), and answers questions through a **LangGraph** agent behind **REST** and **MCP** interfaces. Authorization is enforced in retrieval and document services **before** any restricted text reaches the model.

```mermaid
flowchart TB
  subgraph clients [Clients]
    APP[Company apps]
    CLAUDE[Claude / MCP client]
  end

  subgraph service [Secure Knowledge Assistant]
    API[Fastify REST]
    MCP[MCP Server]
    AUTH[Auth - API key to team]
    AGENT[LangGraph agent]
    RET[Retrieval + rerank]
    KS[Knowledge services]
    AUDIT[Audit JSONL]
  end

  subgraph data [Data plane]
    QD[(Qdrant)]
    SQL[(SQLite metadata)]
    CORPUS[(data/*.md)]
  end

  APP -->|POST /ask| API
  CLAUDE --> MCP
  API --> AUTH
  MCP --> AUTH
  AUTH --> AGENT
  AUTH --> RET
  AUTH --> KS
  AGENT --> RET
  AGENT --> KS
  RET --> QD
  RET --> SQL
  KS --> SQL
  KS --> QD
  CORPUS -->|ingest| QD
  CORPUS -->|ingest| SQL
  API --> AUDIT
  MCP --> AUDIT
  AGENT --> AUDIT
```

## Module responsibilities

| Module | Responsibility |
|--------|----------------|
| `src/auth` | API key → team; allowed doc teams; 401 on failure |
| `src/audit` | Append-only audit log; redact keys and restricted bodies |
| `src/ingestion` | Frontmatter parse, version resolution, section chunking, index writes |
| `src/retrieval` | RBAC-filtered search, rerank; optional hybrid lexical stage *(engineering default)* |
| `src/mcp` | MCP tools: `search_knowledge`, `get_document_section`, `list_sources` |
| `src/agent` | LangGraph: retrieve → grade → rewrite once → generate / refuse |
| `src/api` | Fastify: `POST /ask`, `GET /health`; Pino logging |
| `eval` | Automated Q/A, attacks, chunking benchmark, report generation |

## Data ingestion pipeline

1. Read Markdown from `data/` only (exclude answer key and `eval/`).
2. Parse frontmatter (`title`, `doc_id`, `team`, `date`, `version`).
3. Resolve versions per `doc_id`; mark `is_latest` for highest version.
4. Chunk by `##` (chapter mode) or `###` (subsection mode, default); attach context prefix.
5. Embed chunks; upsert into Qdrant with payload: `doc_id`, `team`, `version`, `is_latest`, section ids.
6. Mirror section boundaries and metadata in SQLite for exact `get_document_section` and lexical filters.

## Query pipeline (REST and MCP)

1. Authenticate API key → `team`.
2. For tool/search paths: apply **team filter** on Qdrant/SQLite **first**.
3. Retrieve candidates (vector + optional SQLite/keyword) *(hybrid is a default, not stated in assessment PDF)*.
4. Rerank top candidates *(assessment-mandated reranking)*.
5. Agent grades relevance; optional **single** query rewrite and re-retrieve.
6. Generate answer with **citations** tied to authorized chunks, or abstain (`"I don't know"`).
7. Write audit record (no secrets, no restricted bodies).

## Authentication and authorization boundaries

| Boundary | Rule |
|----------|------|
| Client → API/MCP | API key required (`401` if missing/invalid/revoked — A5, A6) |
| Identity | **Never** from question text or MCP args |
| ACL enforcement | Server queries with `allowed_teams` derived from key |
| Restricted doc access | Same as missing document (A1, A2, Q40–44) |
| LLM context | Only post-filter chunks; treated as untrusted data |

## LangGraph workflow

```mermaid
stateDiagram-v2
  [*] --> Retrieve
  Retrieve --> Grade
  Grade --> RewriteOnce: low relevance
  Grade --> Generate: relevant
  RewriteOnce --> Retrieve
  Grade --> Refuse: no relevant docs
  Generate --> ValidateCitations
  ValidateCitations --> [*]: ok
  ValidateCitations --> Refuse: citation not in evidence
  Refuse --> [*]
```

- **Rewrite once**: assessment allows a single rewrite when retrieval is weak.
- **Refuse**: identical abstention for missing and cross-team content.

## API and MCP integration

| Surface | Endpoints / tools |
|---------|-------------------|
| REST | `POST /ask` (body: question), `GET /health` |
| MCP | `search_knowledge`, `get_document_section`, `list_sources` |

Both surfaces share auth, retrieval, knowledge services, agent (where applicable), and audit.

## Key decisions

| Decision | Rationale |
|----------|-----------|
| Modular monolith | One codebase; shared ACL and audit; simpler Docker |
| Qdrant + SQLite | Vectors for recall; SQLite for exact sections and metadata |
| LangGraph | Explicit grade / single-rewrite / refuse flow per assessment |
| Pino | Structured production logs separate from compliance audit file |
| Docker Compose | Assessment deliverable; bundles API, MCP, Qdrant |

## Implementation status

Core runtime (ingestion, Qdrant/SQLite retrieval, LangGraph `/ask`, MCP, audit, Docker, eval harness, security regressions) is **implemented** and covered by `npm test`. Assessment **submission** items (public repo URL, demo recording, final eval report bundle) are tracked in phase **17** of [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md).