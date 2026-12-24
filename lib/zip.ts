import fs from 'node:fs';
import { Readable } from 'node:stream';
import zlib from 'node:zlib';

export class ZipTooLargeError extends Error {}

// Leave room for headers, central directory and EOCD under the 4 GB ZIP32 cap.
export const MAX_ZIP_BYTES = 0xffffffff - 65536;

export interface ZipBufferSource {
  kind: 'buffer';
  data: Buffer | Uint8Array | string;
}

export interface ZipFileSource {
  kind: 'file';
  absolutePath: string;
}

export interface ZipInputEntry {
  name: string;
  source: ZipBufferSource | ZipFileSource;
  mtime?: Date;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

const nativeCrc32 = (
  zlib as unknown as { crc32?: (data: Uint8Array, value?: number) => number }
).crc32;

export function crc32Update(crc: number, data: Uint8Array): number {
  if (nativeCrc32) return nativeCrc32(data, crc) >>> 0;
  let c = (crc ^ 0xffffffff) >>> 0;
  for (let i = 0; i < data.length; i++) {
    c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function crc32(data: Uint8Array | string): number {
  const bytes = typeof data === 'string' ? Buffer.from(data, 'utf8') : data;
  return crc32Update(0, bytes);
}

function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear());
  const time =
    ((date.getHours() & 0x1f) << 11) |
    ((date.getMinutes() & 0x3f) << 5) |
    (Math.floor(date.getSeconds() / 2) & 0x1f);
  const day =
    (((year - 1980) & 0x7f) << 9) |
    (((date.getMonth() + 1) & 0x0f) << 5) |
    (date.getDate() & 0x1f);
  return { time, date: day };
}

interface CentralRecord {
  name: Buffer;
  flags: number;
  method: number;
  time: number;
  date: number;
  crc: number;
  size: number;
  offset: number;
}

function sourceSize(source: ZipBufferSource | ZipFileSource): number {
  if (source.kind === 'buffer') {
    return typeof source.data === 'string'
      ? Buffer.byteLength(source.data, 'utf8')
      : source.data.byteLength;
  }
  return fs.statSync(source.absolutePath).size;
}

export function createZipStream(
  entries: ZipInputEntry[],
  options: { maxBytes?: number } = {}
): Readable {
  const limit = options.maxBytes ?? MAX_ZIP_BYTES;
  let total = 0;
  for (const entry of entries) {
    const nameLen = Buffer.byteLength(entry.name, 'utf8');
    total += 30 + nameLen + 16 + 46 + nameLen;
    total += sourceSize(entry.source);
    if (total > limit) {
      throw new ZipTooLargeError(`zip size exceeds limit of ${limit} bytes`);
    }
  }
  const iterable = (async function* () {
    const central: CentralRecord[] = [];
    let offset = 0;

    for (const entry of entries) {
      const name = Buffer.from(entry.name, 'utf8');
      const { time, date } = dosDateTime(entry.mtime ?? new Date());
      const flags = 0x0808; // UTF-8 names + data descriptor
      const localOffset = offset;

      const header = Buffer.alloc(30);
      header.writeUInt32LE(0x04034b50, 0);
      header.writeUInt16LE(20, 4);
      header.writeUInt16LE(flags, 6);
      header.writeUInt16LE(0, 8); // stored
      header.writeUInt16LE(time, 10);
      header.writeUInt16LE(date, 12);
      header.writeUInt32LE(0, 14);
      header.writeUInt32LE(0, 18);
      header.writeUInt32LE(0, 22);
      header.writeUInt16LE(name.length, 26);
      header.writeUInt16LE(0, 28);
      yield header;
      yield name;
      offset += header.length + name.length;

      let crc = 0;
      let size = 0;
      if (entry.source.kind === 'buffer') {
        const data =
          typeof entry.source.data === 'string'
            ? Buffer.from(entry.source.data, 'utf8')
            : Buffer.from(entry.source.data);
        crc = crc32(data);
        size = data.length;
        if (size > 0) yield data;
      } else {
        const stream = fs.createReadStream(entry.source.absolutePath);
        for await (const chunk of stream) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          crc = crc32Update(crc, buf);
          size += buf.length;
          yield buf;
        }
      }
      offset += size;

      const descriptor = Buffer.alloc(16);
      descriptor.writeUInt32LE(0x08074b50, 0);
      descriptor.writeUInt32LE(crc, 4);
      descriptor.writeUInt32LE(size, 8);
      descriptor.writeUInt32LE(size, 12);
      yield descriptor;
      offset += descriptor.length;

      central.push({
        name,
        flags,
        method: 0,
        time,
        date,
        crc,
        size,
        offset: localOffset,
      });
    }

    const centralStart = offset;
    for (const rec of central) {
      const header = Buffer.alloc(46);
      header.writeUInt32LE(0x02014b50, 0);
      header.writeUInt16LE(0x0314, 4);
      header.writeUInt16LE(20, 6);
      header.writeUInt16LE(rec.flags, 8);
      header.writeUInt16LE(rec.method, 10);
      header.writeUInt16LE(rec.time, 12);
      header.writeUInt16LE(rec.date, 14);
      header.writeUInt32LE(rec.crc, 16);
      header.writeUInt32LE(rec.size, 20);
      header.writeUInt32LE(rec.size, 24);
      header.writeUInt16LE(rec.name.length, 28);
      header.writeUInt16LE(0, 30);
      header.writeUInt16LE(0, 32);
      header.writeUInt16LE(0, 34);
      header.writeUInt16LE(0, 36);
      header.writeUInt32LE(0, 38);
      header.writeUInt32LE(rec.offset, 42);
      yield header;
      yield rec.name;
      offset += header.length + rec.name.length;
    }
    const centralSize = offset - centralStart;

    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(central.length, 8);
    eocd.writeUInt16LE(central.length, 10);
    eocd.writeUInt32LE(centralSize, 12);
    eocd.writeUInt32LE(centralStart, 16);
    eocd.writeUInt16LE(0, 20);
    yield eocd;
  })();

  return Readable.from(iterable);
}
