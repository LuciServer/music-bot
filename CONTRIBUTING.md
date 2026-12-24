# Contributing

## Test layout and naming

Tests live in a `__tests__` folder inside the same folder as the code they cover. Every folder that
contains a component, hook or library module with tests must have its own `__tests__` directory.

Naming convention:

- `.test.ts` — unit / functional tests for a module (`foo.ts` → `__tests__/foo.test.ts`).
- `.browser.tsx` — component and DOM tests run in a real browser via Vitest browser mode (`Foo.tsx`
  → `__tests__/Foo.browser.tsx`).
- `.spec.ts` — Playwright E2E tests only, kept in `e2e/`.
- Python tests go in a `__tests__` folder (`main.py` → `__tests__/test_main.py`).

Examples:

```
lib/downloader.ts                → lib/__tests__/downloader.test.ts
components/molecules/button.tsx  → components/molecules/__tests__/button.browser.tsx
components/molecules/filter-system/filter-bar.tsx
                                 → components/molecules/filter-system/__tests__/filter-bar.browser.tsx
app/api/playlists/[id]/download/route.ts
                                 → app/api/playlists/[id]/download/__tests__/route.test.ts
```

Rules:

- Do not place test files next to source files outside `__tests__`.
- Use `.test.ts` for Node unit tests and `.browser.tsx` for browser component tests — never
  `.test.tsx` or `.browser.ts`.
- If a folder groups several related components/helpers (e.g.
  `components/molecules/filter-system/`), put its `__tests__/` folder inside that grouped folder.
- A test filename must match its source file (`foo.test.ts` for `foo.ts`), or start with the source
  basename plus a dash for focused suites (`apple-music-auth.test.ts` for `apple-music.ts`).

## Running tests

```bash
npm run test:layout    # verify test file locations and naming
npm test               # Node unit tests (node --test)
npm run test:browser   # Vitest browser component tests (Chromium via Playwright)
npm run test:e2e       # Playwright E2E suite
uv run pytest -q       # Python service tests
```

`npm run test:all` runs the layout check, unit tests, browser tests and E2E. The layout check runs
in CI and rejects misplaced or misnamed tests.
