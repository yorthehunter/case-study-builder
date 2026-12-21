import { describe, expect, it } from 'vitest';
import {
  LARGE_IMAGE_BYTES,
  MAX_IMAGE_BYTES,
  choosePath,
  classifyFile,
  countProblem,
  formatBytes,
  slugBase,
} from '../editor/images/intake';

const file = (name: string, type: string, size = 1000) => ({ name, type, size });

describe('which files are accepted', () => {
  it('takes the five raster types', () => {
    for (const [name, type, ext] of [
      ['a.png', 'image/png', 'png'],
      ['a.jpeg', 'image/jpeg', 'jpg'],
      ['a.webp', 'image/webp', 'webp'],
      ['a.gif', 'image/gif', 'gif'],
      ['a.avif', 'image/avif', 'avif'],
    ] as const) {
      expect(classifyFile(file(name, type))).toEqual({ ok: true, type, ext });
    }
  });

  it('uses the extension only when the browser gave no type', () => {
    expect(classifyFile(file('shot.PNG', ''))).toMatchObject({ ok: true, ext: 'png' });
    // A type that is not an image wins over a friendly-looking extension.
    expect(classifyFile(file('shot.png', 'application/pdf'))).toMatchObject({ ok: false });
  });

  it('refuses SVG with a way forward', () => {
    const r = classifyFile(file('logo.svg', 'image/svg+xml'));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toMatch(/SVG is not supported yet.*PNG/);
    expect(classifyFile(file('logo.svg', ''))).toMatchObject({ ok: false });
  });

  it('refuses things that are not images, empty files and giant files, naming the file', () => {
    expect(classifyFile(file('notes.pdf', 'application/pdf'))).toMatchObject({ ok: false, reason: expect.stringContaining('notes.pdf') });
    expect(classifyFile(file('empty.png', 'image/png', 0))).toMatchObject({ ok: false, reason: expect.stringContaining('empty') });
    const big = classifyFile(file('huge.png', 'image/png', MAX_IMAGE_BYTES + 1));
    expect(big).toMatchObject({ ok: false });
    expect(!big.ok && big.reason).toContain('huge.png');
  });

  it('keeps a large file but says so', () => {
    expect(classifyFile(file('ok.png', 'image/png', LARGE_IMAGE_BYTES))).toEqual({ ok: true, type: 'image/png', ext: 'png' });
    const r = classifyFile(file('big.png', 'image/png', LARGE_IMAGE_BYTES + 1));
    expect(r).toMatchObject({ ok: true, warning: expect.stringContaining('5.0 MB') });
  });

  it('formats sizes in plain units', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2 kB');
    expect(formatBytes(3.5 * 1024 * 1024)).toBe('3.5 MB');
  });
});

describe('what an image is called', () => {
  it('makes a safe short name from the file name', () => {
    expect(slugBase('Booking Flow (v2).png')).toBe('booking-flow-v2');
    expect(slugBase('Café Menü.JPG')).toBe('cafe-menu');
    expect(slugBase('../../etc/passwd.png')).toBe('etc-passwd');
    expect(slugBase('日本語.png')).toBe('');
    expect(slugBase('a'.repeat(100) + '.png').length).toBeLessThanOrEqual(40);
  });

  it('treats the names browsers give pasted screenshots as no name', () => {
    expect(slugBase('image.png')).toBe('');
    expect(slugBase('Image.PNG')).toBe('');
    expect(slugBase('untitled.png')).toBe('');
  });

  it('keeps a real name, and numbers repeats', () => {
    expect(choosePath('flow.png', 'png', new Set())).toBe('images/flow.png');
    expect(choosePath('flow.png', 'png', new Set(['images/flow.png']))).toBe('images/flow-2.png');
    expect(choosePath('flow.png', 'png', new Set(['images/flow.png', 'images/flow-2.png']))).toBe('images/flow-3.png');
  });

  it('names an unnamed screenshot from the fallback and counts up', () => {
    expect(choosePath('image.png', 'png', new Set())).toBe('images/figure-1.png');
    expect(choosePath('image.png', 'png', new Set(['images/figure-1.png']))).toBe('images/figure-2.png');
    expect(choosePath('image.png', 'png', new Set(), 'hero')).toBe('images/hero-1.png');
  });

  it('is only taken by the same name and kind: a png and a jpg of one name can coexist', () => {
    expect(choosePath('flow.jpg', 'jpg', new Set(['images/flow.png']))).toBe('images/flow.jpg');
  });
});

describe('how many files a block needs', () => {
  it('wants exactly two for a before and after', () => {
    expect(countProblem('compare', 2)).toBeNull();
    expect(countProblem('compare', 1)).toMatch(/exactly 2.*You chose 1/);
    expect(countProblem('compare', 3)).toMatch(/exactly 2/);
  });

  it('wants three to eight for a gallery, together', () => {
    expect(countProblem('gallery', 3)).toBeNull();
    expect(countProblem('gallery', 8)).toBeNull();
    expect(countProblem('gallery', 2)).toMatch(/3 to 8.*figures/);
    expect(countProblem('gallery', 9)).toMatch(/at most 8/);
  });

  it('checks the room left in a gallery that exists', () => {
    expect(countProblem('galleryMore', 2, 3)).toBeNull();
    expect(countProblem('galleryMore', 4, 3)).toMatch(/room for 3 images more/);
    expect(countProblem('galleryMore', 1, 0)).toMatch(/already has 8/);
  });
});
