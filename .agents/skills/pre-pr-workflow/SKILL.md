---
name: pre-pr-workflow
description:
  Run every backend and frontend gate, audit domain-sensitive code and secrets, and prepare a
  compliant Conventional Commit before opening a PR.
---

# Pre-PR workflow

Run from the repository root. Do not open a PR until every step passes.

## 1. Backend gates

```bash
cd backend
uv run ruff format --check .
uv run ruff check .
uv run mypy src tests
uv run pytest --cov=isnipe_scanner --cov-fail-under=91 --cov-report=term-missing
```

- Confirm every `src/isnipe_scanner/**` module has a matching `tests/unit/test_<module>.py`.
- Coverage below 91 fails the gate; add tests, never `# pragma: no cover` without a comment
  explaining why.
- Any `# noqa` must be line-level with a rationale.

## 2. Frontend gates

```bash
cd frontend
npm run typecheck
npm run lint
npm run lint:css
npm run format:check
npm run test -- --coverage
npm run build
```

- Vitest thresholds: 91 statements, 90 branches, 91 functions, 91 lines.
- Test layout: colocated `__tests__/` next to source; functional tests are `*.test.ts`, component
  tests are `*.browser.tsx`; `npm run lint:tests` must pass (also part of `npm run lint`). Shared
  fixtures/setup live in `test-utils/`.
- `next build` must be clean with no type or lint errors.

## 3. Domain audit

- **FIFO math**: one lot per `(leader_wallet, mint)`; repeated BUYs ignored; any SELL closes the
  lot; fees/slippage applied per the AGENTS.md rules.
- **Lag ticks**: nearest tick at/after target within the search window; fallback is leader price +
  haircut or `MISSING_LAG_SKIP`; no silent drops.
- **Hot → Cold**: detached row count equals cold inserted count before `DROP`; failure keeps the
  detached partition; detach runs in autocommit.
- **Neon**: only `SELECT`; no write path; eligible cohort is `VERIFIED` + `DECAYED_ALPHA`.
- **Numeric fidelity**: no casts from `DOUBLE PRECISION`/float to integers in the replay path.
- **`.env.example`**: every settings field present; no real secrets.

## 4. Hygiene

- `git diff --stat` reviewed; no `.env`, DSNs, cookies, keys, dumps, or `node_modules`.
- Commit subject is Conventional Commits and `< 72` characters.
- Branch is based on current `main`.

## 5. PR body

Use exactly these sections:

```markdown
## Title

### Why?

### What?

### How?

### What Next?
```

Add labels (`feat|fix|refactor|perf|test|chore` + `api|worker|storage|simulator|ui`) and the author.
Do not merge without explicit approval.
