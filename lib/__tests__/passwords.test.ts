import test from 'node:test';
import assert from 'node:assert/strict';

import { hashPassword, verifyPassword } from '../passwords.ts';

test('hashPassword produces a verifiable scrypt hash', async () => {
  const hash = await hashPassword('correct horse battery staple');
  assert.match(hash, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{128}$/);
  assert.equal(
    await verifyPassword('correct horse battery staple', hash),
    true
  );
  assert.equal(await verifyPassword('wrong password', hash), false);
  assert.equal(await verifyPassword('anything', 'garbage'), false);
});
