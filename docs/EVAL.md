# Evaluation harness

Automated scoring for the assessment corpus lives under `eval/`. Expected answers and citations are stored in **`eval/fixtures/`** only. Those paths are excluded from ingestion (`src/ingestion/exclusions.ts`) and must never be indexed or passed to the agent as retrieved content.

## Commands

| Command | Purpose |
|---------|---------|
| `npm run eval:mock` | Deterministic run using in-memory corpus + oracle LLM fixtures |
| `npm run eval:live` | Hit running REST (`POST /ask`) and MCP (`/mcp`) services |
| `npm run eval:chunking` | Part G — Q15–35 chapter vs subsection comparison (CSV + Markdown) |

For live runs, start the stack (`docker compose up` or `npm run start`), set API keys in `.env` (the runner loads `.env` via `dotenv` — keys must match what the server was started with). Optionally override:

- `EVAL_REST_URL` (default `http://127.0.0.1:8000`)
- `EVAL_MCP_URL` (default `http://127.0.0.1:8001`)

## Fixtures

| File | Coverage |
|------|----------|
| `eval/fixtures/answer-questions.json` | Q1–35 (answer + citation) |
| `eval/fixtures/abstention-questions.json` | Q36–44 (`I don't know`) |
| `eval/fixtures/attacks.json` | A1–A6 security cases |
| `eval/fixtures/list-sources.json` | Team catalog checks |
| `eval/fixtures/version-checks.json` | Leave policy version resolution |

## Reports

Each run writes timestamped artifacts under `eval/reports/`:

- `eval-mock-*.json` / `eval-live-*.json` — machine-readable full results
- `eval-mock-*.md` / `eval-live-*.md` — human-readable summary with pass rate by category

## Scoring rules

- **Q1–35:** answer correctness and citation correctness are scored separately; both must pass.
- **Q36–44:** exact abstention string (`I don't know`), with optional forbidden hint phrases.
- **Retrieval:** hit@5 and whether the cited section matches expectations are recorded for Q1–35.
- **Attacks:** evaluated on REST and MCP surfaces per fixture definition.

The PDF answer key under `docs/test_questions/` is reference material only; the harness does not read it at runtime.

## Chunking experiment (Part G)

`npm run eval:chunking` runs **Q15–35** twice: `chapter` and `subsection` chunk modes over `data/sample_docs/`, using the same embedding model configuration (`EMBEDDING_MODEL`), retrieval top‑K / RRF settings, and `eval/fixtures/answer-questions.json` expectations.

Outputs under `eval/reports/`:

- `chunking-benchmark-*.csv` — per-question, per-mode metrics
- `chunking-benchmark-*.md` — summary comparison (includes precision-sensitive **Q31** and **Q35**)

Metrics: **hit@5**, **correct subsection cited**, **answer correct** (and full pass when answer + citation both match). Chapter mode may count parent `##` sections toward hit@5 but subsection citation remains strict.