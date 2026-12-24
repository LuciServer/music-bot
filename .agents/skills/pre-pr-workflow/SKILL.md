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
uv run ruff format --check main.py __tests__/test_main.py
uv run ruff check main.py __tests__/test_main.py
uv run mypy
uv run pytest --cov=main --cov-fail-under=60 --cov-report=term-missing
```

- Python tests live in `__tests__/` (`main.py` → `__tests__/test_main.py`).
- Coverage below 60 fails the gate; add tests instead of lowering coverage.
- Any `# noqa` must be line-level with a rationale.

## 2. Frontend gates

```bash
npm run test:layout
npm run typecheck
npm run format:check
npm test
npm run test:coverage
npm run test:browser
npm run test:e2e
npm run build
```

- Test layout: tests live in `__tests__/` next to the source; functional tests are `*.test.ts`,
  component tests are `*.browser.tsx` (Vitest browser mode), Playwright E2E lives in
  `e2e/*.spec.ts`. `npm run test:layout` enforces this.
- Node coverage thresholds: 70 lines / 70 branches / 70 functions.
- `npm run build` must be clean with no type errors.

## 3. Domain audit

- **Slack tokens / OAuth**: `SLACK_APP_TOKEN`, `SLACK_BOT_TOKEN`, OAuth install state and
  installation files stay out of logs and diffs; states expire and are single-use.
- **Apple Music auth**: cookies and `media-user-token` are never logged or committed; 401/403
  triggers one Slack notification per token.
- **Playlist ownership/RBAC**: member visibility and owner/admin checks stay enforced server-side in
  playlist, download, and ZIP routes.
- **MUSIC_DIR safety**: playlist ZIP / file routes resolve paths under `MUSIC_DIR` only, reject
  oversized archives (4 GB guard), and never expose files outside the library root.
- **`.env.example`**: new env vars documented with placeholders only; no real secrets.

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

Add labels (`feat|fix|refactor|perf|test|chore` + `api|worker|ui`) and the author. Do not merge
without explicit approval.
