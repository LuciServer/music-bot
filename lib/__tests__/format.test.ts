import test from 'node:test';
import assert from 'node:assert/strict';

import { formatDuration, formatTotal } from '../format.ts';
import { cn } from '../utils.ts';

test('formatDuration formats m:ss and empty values', () => {
  assert.equal(formatDuration(0), '');
  assert.equal(formatDuration(65000), '1:05');
  assert.equal(formatDuration(180000), '3:00');
  assert.equal(formatDuration(3600000), '60:00');
});

test('formatTotal formats minutes and hours', () => {
  assert.equal(formatTotal(0), '');
  assert.equal(formatTotal(300000), '5 min');
  assert.equal(formatTotal(3900000), '1 hr 5 min');
});

test('cn merges class names and tailwind conflicts', () => {
  assert.equal(cn('a', false && 'b', 'c'), 'a c');
  assert.equal(cn('p-2', 'p-4'), 'p-4');
});
