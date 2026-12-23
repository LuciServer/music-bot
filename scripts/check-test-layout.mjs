import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  'playwright-report',
  'test-results',
  '.agent',
  '.venv',
  '__pycache__',
  '.mypy_cache',
  '.pytest_cache',
  '.ruff_cache',
  'coverage',
]);

const errors = [];
const files = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else files.push(full);
  }
}

walk(ROOT);

const rel = file => path.relative(ROOT, file).split(path.sep).join('/');
const stemOf = name => name.replace(/\.(test|browser|spec)\.(ts|tsx)$/, '');

for (const file of files) {
  const relative = rel(file);
  const name = path.basename(file);
  const dir = path.dirname(file);
  const inTestsDir = relative.split('/').includes('__tests__');

  if (/\.spec\.ts$/.test(name)) {
    if (!relative.startsWith('e2e/')) {
      errors.push(`${relative}: Playwright specs must live under e2e/`);
    }
    continue;
  }

  if (/\.test\.tsx$/.test(name) || /\.browser\.ts$/.test(name)) {
    errors.push(
      `${relative}: use .test.ts for unit tests or .browser.tsx for component tests`
    );
    continue;
  }

  if (/^test_.*\.py$/.test(name)) {
    if (!inTestsDir) {
      errors.push(`${relative}: Python tests must live in a __tests__ folder`);
    }
    continue;
  }

  const isUnit = /\.test\.ts$/.test(name);
  const isBrowser = /\.browser\.tsx$/.test(name);
  if (!isUnit && !isBrowser) continue;

  if (!inTestsDir) {
    errors.push(`${relative}: tests must live in a __tests__ folder`);
    continue;
  }

  const sourceDir = path.dirname(dir);
  const testStem = stemOf(name);
  const siblings = fs
    .readdirSync(sourceDir, { withFileTypes: true })
    .filter(e => e.isFile())
    .map(e => e.name);
  const matchesSource = siblings.some(sibling => {
    if (/\.(test|browser)\.(ts|tsx)$/.test(sibling)) return false;
    const base = path.basename(sibling, path.extname(sibling));
    const ext = path.extname(sibling);
    if (isBrowser && ext !== '.tsx') return false;
    return base === testStem || testStem.startsWith(`${base}-`);
  });
  if (!matchesSource) {
    errors.push(
      `${relative}: no matching source file for "${testStem}" in ${rel(sourceDir) || '.'}`
    );
  }
}

if (errors.length) {
  console.error(`Test layout violations (${errors.length}):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}
console.log('Test layout OK');
