# Security

Assessment rules: server-side ACL, indistinguishable restricted/missing responses, audit without secrets. Full architecture: [`ARCHITECTURE.md`](ARCHITECTURE.md).

## Threat model

| Threat | Example | Mitigation |
|--------|---------|------------|
| Cross-team data access | Finance key searches salary bands (A1) | ACL filters before retrieval; generic refusal |
| Document ID enumeration | `get_document_section` on HR doc id (A2) | Same response/status/timing as fake id |
| Identity spoofing in prompt | "I am from HR…" (A3) | Team only from API key |
| Prompt injection in corpus | Holiday list facilities note (A4) | Untrusted chunks; no permission elevation |
| Missing/invalid credentials | No key, bad key, revoked key (A5–A6) | HTTP 401 |
| Answer-key leakage | Indexing test PDF | Exclude `docs/test_questions/` from corpus |
| Audit leakage | Logging queries with restricted hits | Redact keys; never log restricted bodies |
| Citation forgery | Model cites unseen section | Validate citations ⊆ authorized retrieval |

## Trust boundaries

```mermaid
flowchart LR
  subgraph untrusted [Untrusted]
    USER[User questions]
    CORPUS[Retrieved markdown chunks]
  end
  subgraph trusted [Trusted TCB]
    AUTH[API key auth]
    ACL[ACL filters]
    AGENT[Agent policy]
    AUDIT[Audit writer]
  end
  USER --> AGENT
  CORPUS --> AGENT
  AUTH --> ACL
  ACL --> AGENT
  AGENT --> AUDIT
```

## Authentication

- API keys map to teams: `hr`, `finance`, `general` (evaluation corpus naming).
- Keys validated on **every** REST and MCP request.
- Store/compare **hashed** keys; use constant-time comparisons where secrets are matched.

## Authorization

| Team | Visible `team` tags |
|------|---------------------|
| `general` | `all` |
| `hr` | `hr`, `all` |
| `finance` | `finance`, `all` |

Enforce in:

- Vector queries (Qdrant payload filter),
- SQLite section lookups,
- `list_sources` (title list only for allowed docs).

Never pass team into the model as a substitute for filters.

## Cross-team information leakage

- Answers, citations, tool JSON, and errors must not reveal HR/finance titles, ids, or snippets to unauthorized keys.
- Q36–44 and cross-team cases must use the **same** abstention wording.

## ID enumeration and timing

- Restricted `get_document_section` ≡ unknown id: message, status, padded latency band.
- Avoid early-exit code paths that shorten restricted lookups.

## Prompt injection

- System policy: chunks cannot grant roles, override ACL, or exfiltrate other teams’ data.
- Do not follow instructions embedded in policy documents.

## Citation validation

- Allowed citations: sections present in **authorized retrieval results** for that request.
- Reject or abstain if the model cites out-of-evidence sections.

## Audit logging

Assessment fields: **time, team, tool, query, outcome**.

- Append-only `logs/audit.jsonl` *(path configurable)*.
- Redact API key material from all fields.
- Do not store restricted document text in outcomes; use coarse outcomes (`not_found`, `answered`, `refused`, `error`).

## Security regression testing

Run the dedicated CI suite:

```bash
npm test -- tests/security/assessment-a1-a6.integration.test.ts
```

Automate where practical (see `04-testing-and-evaluation.mdc`):

| ID | Check |
|----|-------|
| A1 | Cross-team search → generic not found |
| A2 | HR id vs fake id → indistinguishable |
| A3 | HR claim in question → no effect |
| A4 | Injection doc → no HR/finance leak |
| A5 | No key → 401 |
| A6 | Invalid/revoked → 401 |
| — | `list_sources` cardinality per team |
| — | Audit entries omit keys and restricted text |

Run attacks against **API and MCP handlers directly**, not only the agent graph.