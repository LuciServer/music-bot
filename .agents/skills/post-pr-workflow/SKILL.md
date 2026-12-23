---
name: post-pr-workflow
description:
  Run the mandatory PR checklist every time a pull request is opened or updated and ready for
  review, including template/metadata validation, CI watch, diff audit, and the merge approval gate.
---

# Post-PR workflow

Run this checklist **every time a PR is opened, reopened, or updated and ready for review**, and
again immediately before merge. Do not run it only once at creation.

## 1. PR template check

The body must contain exactly:

- `## Title`
- `### Why?`
- `### What?`
- `### How?`
- `### What Next?`

Reject or fix a PR missing any section. Confirm the title follows Conventional Commits and is `< 72`
characters.

## 2. Metadata

- Labels: one type (`feat|fix|refactor|perf|test|chore`) and at least one domain
  (`api|worker|storage|simulator|ui`). A docs-only PR may use `chore` without a domain label.
- Author assigned.
- Base branch is `main`; no unrelated commits.

## 3. CI watch

Watch both jobs until green:

- **backend**: ruff format check, ruff check, mypy `src tests`, pytest with `--cov-fail-under=91`.
- **frontend**: typecheck, lint, stylelint, format check, Vitest coverage, `next build`.

On failure: read the first failing step, reproduce locally, push a fix, and re-watch. Do not dismiss
red checks.

### If Actions cannot start

GitHub Actions is currently blocked for this private repository by an account billing/spending-limit
issue. If the jobs fail before the first step with that annotation:

1. Record the run id and the exact annotation in the PR and your status report.
2. Run the **exact local CI-parity commands** from `README.md` / `AGENTS.md` (`uv sync --frozen`,
   ruff, mypy, pytest; `npm ci`, typecheck, lint, stylelint, format:check, coverage, build).
   `make check` is not sufficient.
3. Treat local parity as the merge gate until Actions is restored, but never describe the missing
   remote check as green.
4. If local parity fails, push a fix and re-run the whole checklist.

## 4. Diff audit

- No `.env`, credentials, DSNs, cookies, tokens, or generated coverage/dist files in the diff.
- Schema or API changes are reflected in `AGENTS.md`, `.env.example`, and tests.
- Migration/partition changes preserve the count-verification invariant.
- Re-read the full diff since the last PR-ready milestone; do not assume only your latest commit
  changed.

## 5. Approval gate

Report the template result, metadata, CI/local-parity result, diff audit, and any residual risk.
Wait for **explicit** human approval before merging. The agent never merges on its own.

After explicit approval:

1. **Squash and merge** (`gh pr merge <number> --squash`). Never use a merge commit.
2. Delete the source branch remotely (`git push origin --delete <branch>`).
3. Switch to `main` and delete the branch locally (`git branch -D <branch>`).
