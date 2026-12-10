# Docker

Run the REST API, MCP server, and Qdrant locally with Docker Compose. Images do **not** contain API keys or `LLM_API_KEY`; provide them via `.env` at runtime.

## Prerequisites

- Docker Engine 24+ with Compose v2
- A `.env` file (see [`.env.docker.example`](../.env.docker.example))

## Quick start

```bash
cp .env.docker.example .env
# Edit .env: team API keys + Ollama URL (see .env.docker.example).
# Run Ollama on the host; use LLM_BASE_URL=http://host.docker.internal:11434/v1

docker compose up --build -d
```

Index the bundled corpus (**separate step**, requires Ollama/embeddings on the host):

```bash
docker compose --profile ingest run --rm ingest
```

Optional: recreate the Qdrant collection if the embedding model dimension changed:

```bash
docker compose --profile ingest run --rm ingest -- --recreate-collection
```

## Services

| Service | Purpose | Ports |
|---------|---------|--------|
| `qdrant` | Vector database | `6333` |
| `app` | REST (`dist/start.js`) + MCP Streamable HTTP | `8000`, `8001` |

Volumes:

- `qdrant_data` — persistent Qdrant storage
- `app_storage` — SQLite metadata (`/app/storage`)
- `app_logs` — audit JSONL (`/app/logs`)

## Health and readiness

| Endpoint | URL | Meaning |
|----------|-----|---------|
| **Liveness** | `GET http://localhost:8000/health` | Process is up (`{ "status": "ok" }`). Used by the container `HEALTHCHECK`. |
| **Readiness** | `GET http://localhost:8000/ready` | `200` when Qdrant and SQLite are reachable; `503` otherwise. Run **ingest** before expecting `ready` to pass fully. |
| **MCP** | `POST http://localhost:8001/mcp` | Streamable HTTP MCP (see [`MCP.md`](MCP.md)). |

Examples:

```bash
curl -sS http://localhost:8000/health
curl -sS http://localhost:8000/ready
```

## API smoke test

```bash
curl -sS -X POST http://localhost:8000/ask \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $GENERAL_API_KEY" \
  -d '{"question":"What does the handbook say about conduct?"}'
```

## Graceful shutdown

`docker compose stop` sends `SIGTERM` to the app. `src/start.ts` closes Fastify and the MCP HTTP server before exit.

## Production image

- Multi-stage build; runtime runs as non-root `node` user
- Command: `node dist/start.js` (compiled TypeScript under `dist/`)
- Ingestion: `node dist/cli/ingest.js` via the `ingest` Compose profile

Build only:

```bash
docker build -t secure-knowledge-assistant:local .
```