# Development guide

## Coding standards

See [`.cursor/rules/01-typescript-standards.mdc`](../.cursor/rules/01-typescript-standards.mdc). Security: [`SECURITY.md`](SECURITY.md).

- Strict TypeScript, Zod at boundaries, Pino for app logs, audit separate from debug logs.
- Small focused modules; no new dependencies without justification in PR/commit notes.

## Feature workflow

1. Read phase in [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md); confirm dependencies complete.
2. Design within **modular monolith** boundaries; ACL before LLM exposure.
3. Implement with tests in the same phase.
4. Update phase **Status** only after tests pass locally.
5. For retrieval/agent changes, run targeted eval cases (Q/A or attacks) when harness exists.

## Testing workflow

- **Unit**: auth, chunking, version resolution, citation validator, sanitizers.
- **Integration**: retrieval with filters, MCP tools, `POST /ask` with test keys.
- **Security**: A1–A6 and enumeration cases.
- **Eval**: full Q1–44 + scoring rubric in `docs/test_questions/` (manual or `npm run eval` when added).

Command placeholders (once `package.json` exists): `npm test`, `npm run typecheck`.

## Typecheck and lint

- `tsc --noEmit` must pass before merge.
- Add ESLint only if introduced project-wide; not required by assessment.

## Git commit strategy

- Small commits per phase or feature slice.
- Message: what + why (e.g. `feat(ingestion): resolve doc_id versions for index`).
- Do not commit `.env`, logs, databases, or vector snapshots.
- Assessment asks for a **public** repository before submission.

## Cursor usage

- Rules in `.cursor/rules/`; assessment context in `00-project-context.mdc`.
- Do not index `docs/test_questions/` or large binary PDFs for codegen context when avoidable.
- Prefer editing canonical docs over duplicating requirements in chat.

## Definition of done (per feature)

- [ ] Code + types + Zod schemas at boundaries
- [ ] Tests added/updated and passing
- [ ] ACL and audit requirements preserved
- [ ] No answer-key or eval leakage into index
- [ ] `IMPLEMENTATION_PLAN.md` phase status updated with evidence
- [ ] README/architecture diagram updated if behavior or deploy shape changes

## Context and token optimization

- Treat `docs/ARCHITECTURE.md` + `docs/SECURITY.md` as references; avoid pasting full assessment PDFs into prompts.
- Use scoped Cursor rules (`globs`) for RAG vs security work.
- Keep agent prompts short; put invariant policies in code and `SECURITY.md`.