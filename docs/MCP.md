# MCP server

The assistant exposes **Model Context Protocol** tools over **Streamable HTTP** (official TypeScript SDK).

## Transport

| Item | Value |
|------|--------|
| Transport | MCP Streamable HTTP (stateless) |
| Default URL | `http://127.0.0.1:8001/mcp` |
| Methods | `POST /mcp` (JSON-RPC); other methods return `405` |

Start the MCP listener (separate from REST):

```bash
npm run mcp
```

Configure the port with `MCP_PORT` in `.env`.

## Authentication

MCP reuses the **same API keys** as `POST /ask`. Send a key on **every HTTP request** to `/mcp`:

- `X-API-Key: <your-key>`
- or `Authorization: Bearer <your-key>`

Keys map to teams (`hr`, `finance`, `general`) in `ApiKeyStore`. **Do not** pass `team` or `role` in tool arguments; authorization is enforced in `KnowledgeService` using the authenticated principal only.

Invalid, missing, or revoked keys receive HTTP **401** with `{ "error": "Unauthorized" }`.

## Tools

| Tool | Purpose |
|------|---------|
| `search_knowledge` | `{ "query": string }` — ACL-filtered hybrid retrieval |
| `get_document_section` | `{ "doc_id", "section_id" }` — latest section lookup |
| `list_sources` | `{}` — visible document titles for the caller's team |

Restricted sections and unknown ids both return the same MCP tool error payload `{ "error": "Not found" }`.

## Claude / MCP client example

```json
{
  "mcpServers": {
    "secure-knowledge": {
      "url": "http://127.0.0.1:8001/mcp",
      "headers": {
        "X-API-Key": "your-general-key"
      }
    }
  }
}
```

## Audit

Each tool invocation flows through the centralized `AuditService` (JSONL at `AUDIT_LOG_PATH` plus structured Pino `audit_event` logs). Records include: timestamp, team, endpoint/tool name, sanitized query, outcome, and **correlation ID** (`X-Correlation-Id` echoed when provided). Raw API keys, bearer tokens, embeddings, and retrieved chunk bodies are never stored.