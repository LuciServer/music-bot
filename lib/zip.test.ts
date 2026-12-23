import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

import { parseStoredZip } from './test-zip-helpers.ts';
import {
  crc32,
  crc32Update,
  createZipStream,
  ZipTooLargeError,
} from './zip.ts';

async function collect(stream: AsyncIterable<unknown>): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk as Buffer));
  return Buffer.concat(chunks);
}

test('crc32 matches the standard vector and supports incremental updates', () => {
  assert.equal(crc32('123456789'), 0xcbf43926);
  const partial = crc32Update(0, Buffer.from('1234'));
  assert.equal(crc32Update(partial, Buffer.from('56789')), 0xcbf43926);
  assert.equal(crc32(new Uint8Array([0, 1, 2])), crc32(Buffer.from([0, 1, 2])));
});

test('createZipStream writes stored buffer and file entries', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-'));
  const filePath = path.join(dir, 'data.bin');
  const payload = Buffer.alloc(70_000);
  for (let i = 0; i < payload.length; i++) payload[i] = i % 251;
  fs.writeFileSync(filePath, payload);

  const buffer = await collect(
    createZipStream([
      { name: 'hello.txt', source: { kind: 'buffer', data: 'hello' } },
      {
        name: 'dir/bytes.txt',
        source: { kind: 'buffer', data: new Uint8Array([1, 2, 3]) },
      },
      { name: 'empty.txt', source: { kind: 'buffer', data: '' } },
      { name: 'data.bin', source: { kind: 'file', absolutePath: filePath } },
      { name: 'ünïcode.txt', source: { kind: 'buffer', data: 'ok' } },
    ])
  );
  assert.equal(buffer.readUInt32LE(0), 0x04034b50);

  const entries = parseStoredZip(buffer);
  assert.equal(entries.size, 5);
  assert.equal(entries.get('hello.txt')?.toString(), 'hello');
  assert.deepEqual([...(entries.get('dir/bytes.txt') ?? [])], [1, 2, 3]);
  assert.equal(entries.get('empty.txt')?.length, 0);
  assert.deepEqual(entries.get('data.bin'), payload);
  assert.equal(entries.get('ünïcode.txt')?.toString(), 'ok');
});

test('createZipStream writes a valid empty archive', async () => {
  const buffer = await collect(createZipStream([]));
  assert.equal(buffer.readUInt32LE(0), 0x06054b50);
  assert.equal(parseStoredZip(buffer).size, 0);
});

test('createZipStream rejects archives above the byte limit before streaming', () => {
  assert.throws(
    () =>
      createZipStream(
        [
          {
            name: 'big.bin',
            source: { kind: 'buffer', data: Buffer.alloc(100) },
          },
        ],
        { maxBytes: 120 }
      ),
    ZipTooLargeError
  );
  assert.doesNotThrow(() =>
    createZipStream(
      [
        {
          name: 'small.bin',
          source: { kind: 'buffer', data: Buffer.alloc(10) },
        },
      ],
      { maxBytes: 1024 }
    )
  );
});
