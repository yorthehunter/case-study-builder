/**
 * The case study package: what goes into the zip, what comes out, and that
 * unzipped it builds into the same reader page as the original.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32 as nodeCrc32, deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { imagePaths } from '../core';
import { packageName, packCaseStudy, unpackCaseStudy, PACKAGE_JSON } from '../core/package';
import { renderPage } from '../reader/render';
import { crc32, readZip, writeZip } from '../core/zip';
import { root, sample } from './helpers';

const MB = 1024 * 1024;
const text = (s: string) => new TextEncoder().encode(s);
const sampleFiles = () =>
  new Map([...imagePaths(sample())].map((p) => [p, new Uint8Array(readFileSync(join(root, 'sample-data', p)))]));

/** A zip with deflated entries, as an operating system writes it. */
function deflatedZip(files: [string, Uint8Array][], lie?: { size: number }): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name);
    const packed = deflateRawSync(data);
    const size = lie?.size ?? data.length;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(n.length, 26);
    locals.push(local, n, packed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(nodeCrc32(data), 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(size, 24);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, n);
    offset += 30 + n.length + packed.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, end]));
}

async function unpackOk(zip: Uint8Array) {
  const r = await unpackCaseStudy(zip, 25 * MB);
  if (!r.ok) throw new Error(r.reason);
  return r;
}

describe('zip', () => {
  it('computes the same checksum as zlib', () => {
    const data = text('The quick brown fox jumps over the lazy dog');
    expect(crc32(data)).toBe(nodeCrc32(data));
  });

  it('reads back what it writes, including non-ASCII names', async () => {
    const zip = writeZip([{ name: 'images/café.png', data: new Uint8Array([1, 2, 3]) }]);
    const [entry] = readZip(zip);
    expect(entry!.name).toBe('images/café.png');
    expect(Array.from(await entry!.read())).toEqual([1, 2, 3]);
  });

  it('notices a changed byte', async () => {
    const zip = writeZip([{ name: 'a.txt', data: text('hello') }]);
    zip[30 + 'a.txt'.length] ^= 0xff;
    await expect(readZip(zip)[0]!.read()).rejects.toThrow('damaged');
  });

  it('says so when the file is not a zip or is cut short', () => {
    expect(() => readZip(text('not a zip at all, just some words'))).toThrow('not a zip');
    const zip = writeZip([{ name: 'a.txt', data: text('hello') }]);
    expect(() => readZip(zip.subarray(0, zip.length - 10))).toThrow('not a zip');
  });
});

describe('package', () => {
  it('holds the JSON and every image the document names', async () => {
    const doc = sample();
    const packed = packCaseStudy(doc, sampleFiles());
    expect(packed.missing).toEqual([]);
    expect(packed.included).toBe(imagePaths(doc).size);
    expect(readZip(packed.bytes).map((e) => e.name).sort()).toEqual([PACKAGE_JSON, ...imagePaths(doc)].sort());
  });

  it('comes back as the same document with the same images', async () => {
    const doc = sample();
    const files = sampleFiles();
    const back = await unpackOk(packCaseStudy(doc, files).bytes);
    expect(back.doc).toEqual(doc);
    expect(back.missing).toEqual([]);
    expect([...back.images.keys()].sort()).toEqual([...files.keys()].sort());
    for (const [path, data] of files) expect(Buffer.from(back.images.get(path)!).equals(Buffer.from(data))).toBe(true);
  });

  it('unzips to what build:reader reads, giving the same page', async () => {
    const doc = sample();
    const zip = packCaseStudy(doc, sampleFiles()).bytes;
    const entries = readZip(zip);
    const json = JSON.parse(new TextDecoder().decode(await entries.find((e) => e.name === PACKAGE_JSON)!.read()));
    const back = await unpackOk(zip);
    const page = (d: typeof doc) => renderPage(d, { cssHref: 'reader.css' });
    expect(page(back.doc)).toBe(page(doc));
    expect(json).toEqual(JSON.parse(JSON.stringify(doc)));
    // Every image the page asks for is in the package, under that address.
    const asked = [...page(doc).matchAll(/<img src="([^"]+)"/g)].map((m) => m[1]!);
    expect(asked.length).toBeGreaterThan(0);
    for (const src of asked) expect(entries.some((e) => e.name === src), src).toBe(true);
  });

  it('reports an image it was not given, and still packs the rest', () => {
    const files = sampleFiles();
    const [first] = files.keys();
    files.delete(first!);
    const packed = packCaseStudy(sample(), files);
    expect(packed.missing).toEqual([first]);
  });

  it('reads a package that was zipped again: deflated, in a folder, with system clutter', async () => {
    const doc = sample();
    const files = sampleFiles();
    const zip = deflatedZip([
      ['my-study/', new Uint8Array()],
      ['__MACOSX/my-study/._case-study.json', text('junk')],
      ['my-study/.DS_Store', text('junk')],
      [`my-study/${PACKAGE_JSON}`, text(JSON.stringify(doc))],
      ...[...files].map(([p, d]): [string, Uint8Array] => [`my-study/${p}`, d]),
    ]);
    const back = await unpackOk(zip);
    expect(back.doc).toEqual(doc);
    expect(back.images.size).toBe(files.size);
  });

  it('unpacks only the images the document names', async () => {
    const doc = sample();
    const zip = writeZip([
      { name: PACKAGE_JSON, data: text(JSON.stringify(doc)) },
      { name: 'images/extra.png', data: text('x') },
      { name: '../outside.png', data: text('x') },
    ]);
    const back = await unpackOk(zip);
    expect(back.images.size).toBe(0);
    expect(back.missing.sort()).toEqual([...imagePaths(doc)].sort());
  });

  it('never treats an address that leads elsewhere as a file in the package', () => {
    for (const bad of ['../x.png', 'images/../../x.png', '/etc/passwd', 'C:\\x.png', 'https://example.com/x.png', 'data:image/png;base64,AA', '//host/x.png', 'a//b.png', '']) {
      expect(packageName(bad), bad).toBeNull();
    }
    expect(packageName('./images/x.png')).toBe('images/x.png');
  });

  it('refuses a file that unpacks to more than it declares', async () => {
    const zip = deflatedZip([[PACKAGE_JSON, new Uint8Array(4 * MB)]], { size: 10 });
    const r = await unpackCaseStudy(zip, 25 * MB);
    expect(r).toEqual({ ok: false, reason: 'A file in the zip is larger than it says it is.' });
  });

  it('leaves out an image over the size limit, and says so', async () => {
    const zip = packCaseStudy(sample(), sampleFiles()).bytes;
    const r = await unpackCaseStudy(zip, 10);
    expect(r.ok && r.skipped.length).toBe(imagePaths(sample()).size);
  });

  it('explains a zip with no case study, bad JSON, and a document that does not fit', async () => {
    const run = async (name: string, body: string) => {
      const r = await unpackCaseStudy(writeZip([{ name, data: text(body) }]), MB);
      return r.ok ? '' : r.reason;
    };
    expect(await run('notes.txt', 'hi')).toContain('no case-study.json');
    expect(await run(PACKAGE_JSON, '{oops')).toContain('not valid JSON');
    expect(await run(PACKAGE_JSON, '{"schema":"other"}')).toContain('not a case study');
  });
});
