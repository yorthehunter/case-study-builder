/**
 * Just enough of the zip format for case study packages: write files without
 * compressing them (the images are compressed already), and read both stored
 * and deflated files, so a package that was unzipped and zipped again by the
 * operating system still imports. No zip64, no encryption.
 *
 * No browser or Node APIs beyond what both provide, so it is tested in Node.
 */

export interface ZipInput {
  /** Path inside the zip, with forward slashes. */
  name: string;
  data: Uint8Array;
}

export interface ZipEntry {
  name: string;
  /** Size once unpacked, as the zip declares it. */
  size: number;
  /** Unpack this file. Rejects if it is damaged or larger than declared. */
  read(): Promise<Uint8Array>;
}

export class ZipError extends Error {}

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const UTF8_NAMES = 0x0800;

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** The date and time form zip uses, to the nearest two seconds, from 1980 on. */
function dosTime(at: Date): { time: number; date: number } {
  const year = Math.max(1980, at.getFullYear());
  return {
    time: (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1),
    date: ((year - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate(),
  };
}

export function writeZip(files: readonly ZipInput[], at: Date = new Date()): Uint8Array {
  const encoder = new TextEncoder();
  const { time, date } = dosTime(at);
  const entries = files.map((f) => ({ name: encoder.encode(f.name), data: f.data, crc: crc32(f.data) }));
  const localSize = entries.reduce((n, e) => n + 30 + e.name.length + e.data.length, 0);
  const centralSize = entries.reduce((n, e) => n + 46 + e.name.length, 0);
  const out = new Uint8Array(localSize + centralSize + 22);
  const view = new DataView(out.buffer);
  let p = 0;
  const u16 = (v: number) => {
    view.setUint16(p, v, true);
    p += 2;
  };
  const u32 = (v: number) => {
    view.setUint32(p, v, true);
    p += 4;
  };
  const bytes = (b: Uint8Array) => {
    out.set(b, p);
    p += b.length;
  };

  const offsets = entries.map((e) => {
    const offset = p;
    u32(LOCAL);
    u16(20);
    u16(UTF8_NAMES);
    u16(0); // stored
    u16(time);
    u16(date);
    u32(e.crc);
    u32(e.data.length);
    u32(e.data.length);
    u16(e.name.length);
    u16(0);
    bytes(e.name);
    bytes(e.data);
    return offset;
  });

  const centralStart = p;
  entries.forEach((e, i) => {
    u32(CENTRAL);
    u16(20);
    u16(20);
    u16(UTF8_NAMES);
    u16(0);
    u16(time);
    u16(date);
    u32(e.crc);
    u32(e.data.length);
    u32(e.data.length);
    u16(e.name.length);
    u16(0); // extra
    u16(0); // comment
    u16(0); // disk
    u16(0); // internal attributes
    u32(0); // external attributes
    u32(offsets[i]!);
    bytes(e.name);
  });

  u32(END);
  u16(0);
  u16(0);
  u16(entries.length);
  u16(entries.length);
  u32(p - 12 - centralStart); // p has moved 12 bytes into this record
  u32(centralStart);
  u16(0);
  return out;
}

async function inflate(data: Uint8Array, limit: number): Promise<Uint8Array> {
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  // A damaged input fails on the reading side too, which is where it is reported.
  void writer.write(data.slice()).catch(() => {});
  void writer.close().catch(() => {});
  const reader = stream.readable.getReader();
  const out = new Uint8Array(limit);
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (n + value.length > limit) {
      void reader.cancel().catch(() => {});
      throw new ZipError('A file in the zip is larger than it says it is.');
    }
    out.set(value, n);
    n += value.length;
  }
  return out.subarray(0, n);
}

/** List the files in a zip. Nothing is unpacked until an entry is read. */
export function readZip(zip: Uint8Array): ZipEntry[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const damaged = () => new ZipError('The zip file is damaged or incomplete.');
  let end = -1;
  // The end record is last, followed only by a comment of at most 65535 bytes.
  for (let i = zip.length - 22; i >= 0 && i >= zip.length - 22 - 0xffff; i--) {
    if (view.getUint32(i, true) === END) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new ZipError('That is not a zip file, or it is incomplete.');
  const count = view.getUint16(end + 10, true);
  let p = view.getUint32(end + 16, true);
  if (count === 0xffff || p === 0xffffffff) throw new ZipError('This zip is too large to import (zip64).');

  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (p + 46 > zip.length || view.getUint32(p, true) !== CENTRAL) throw damaged();
    const flags = view.getUint16(p + 8, true);
    const method = view.getUint16(p + 10, true);
    const crc = view.getUint32(p + 16, true);
    const packed = view.getUint32(p + 20, true);
    const size = view.getUint32(p + 24, true);
    const nameLength = view.getUint16(p + 28, true);
    const skip = view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = decoder.decode(zip.subarray(p + 46, p + 46 + nameLength));
    p += 46 + nameLength + skip;

    entries.push({
      name,
      size,
      async read() {
        if (flags & 1) throw new ZipError('The zip is password protected.');
        if (local + 30 > zip.length || view.getUint32(local, true) !== LOCAL) throw damaged();
        const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
        if (start + packed > zip.length) throw damaged();
        const raw = zip.subarray(start, start + packed);
        if (method !== 0 && method !== 8) throw new ZipError(`"${name}" uses a kind of compression this editor cannot read.`);
        let data: Uint8Array;
        try {
          data = method === 0 ? raw.slice() : await inflate(raw, size);
        } catch (e) {
          throw e instanceof ZipError ? e : damaged();
        }
        if (data.length !== size || crc32(data) !== crc) throw damaged();
        return data;
      },
    });
  }
  return entries;
}
