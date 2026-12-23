# Agent instructions

## Test layout

- Put tests in a `__tests__` folder inside the folder that owns the code.
- `.test.ts` for unit/functional tests, `.browser.tsx` for browser component tests (Vitest browser
  mode), `.spec.ts` only under `e2e/` for Playwright, and `test_*.py` for Python under `__tests__/`.
- Test filename = source basename (or source basename + `-<focus>`), never `.test.tsx` /
  `.browser.ts`.
- Run `npm run test:layout` before finishing; it enforces the rules above.
- See `CONTRIBUTING.md` for examples and the full command list.
