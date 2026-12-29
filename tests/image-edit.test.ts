import { describe, expect, it } from 'vitest';
import {
  EditError,
  addBlock,
  addGalleryImages,
  imagePaths,
  moveGalleryImage,
  newDocument,
  parseCaseStudy,
  patchImage,
  removeGalleryImage,
  setHero,
  updateHero,
  type CaseStudyDoc,
  type ImageData,
} from '../core';
import { sample } from './helpers';

const img = (src: string, extra: Partial<ImageData> = {}): ImageData => ({ src, width: 1600, height: 900, alt: '', caption: '', ...extra });

const gallery = (doc: CaseStudyDoc) => {
  const b = doc.sections.flatMap((s) => s.blocks).find((x) => x.id === 'b_so_3');
  if (b?.type !== 'gallery') throw new Error('sample changed');
  return b;
};

describe('adding image blocks', () => {
  it('adds a figure with its picture, and the document stays valid', () => {
    const doc = addBlock(newDocument('cs_1'), 's_1', 'figure', { id: 'b_1', with: img('images/figure-1.png') });
    const block = doc.sections[0]!.blocks[0]!;
    expect(block).toMatchObject({ type: 'figure', src: 'images/figure-1.png', width: 1600, alt: '', caption: '', origin: 'human', status: 'confirmed' });
    expect(parseCaseStudy(doc).ok).toBe(true);
  });

  it('adds a before and after, and a gallery of three, and refuses a gallery of two', () => {
    let doc = addBlock(newDocument('cs_1'), 's_1', 'compare', { with: { before: img('images/a.png'), after: img('images/b.png') } });
    doc = addBlock(doc, 's_1', 'gallery', { with: { items: [img('images/1.png'), img('images/2.png'), img('images/3.png')] } });
    expect(parseCaseStudy(doc).ok).toBe(true);
    expect(() => addBlock(newDocument('cs_1'), 's_1', 'gallery', { with: { items: [img('images/1.png'), img('images/2.png')] } })).toThrow(EditError);
  });
});

describe('replacing and describing a picture', () => {
  it('keeps the alt text and caption when the picture is replaced', () => {
    const doc = sample();
    const before = doc.sections.flatMap((s) => s.blocks).find((b) => b.id === 'b_re_2');
    if (before?.type !== 'figure') throw new Error('sample changed');
    const next = patchImage(doc, 'b_re_2', { kind: 'figure' }, { src: 'images/new.png', width: 2000, height: 1000 });
    const after = next.sections.flatMap((s) => s.blocks).find((b) => b.id === 'b_re_2');
    expect(after).toMatchObject({ src: 'images/new.png', width: 2000, height: 1000, alt: before.alt, caption: before.caption });
  });

  it('changes one side of a comparison and leaves the other', () => {
    const doc = sample();
    const next = patchImage(doc, 'b_so_2', { kind: 'after' }, { alt: 'The new flow, one screen shorter.' });
    const compare = next.sections.flatMap((s) => s.blocks).find((b) => b.id === 'b_so_2');
    const was = doc.sections.flatMap((s) => s.blocks).find((b) => b.id === 'b_so_2');
    if (compare?.type !== 'compare' || was?.type !== 'compare') throw new Error('sample changed');
    expect(compare.after.alt).toBe('The new flow, one screen shorter.');
    expect(compare.before).toBe(was.before);
  });

  it('changes one gallery image and leaves the others', () => {
    const doc = sample();
    const next = patchImage(doc, 'b_so_3', { kind: 'gallery', index: 1 }, { caption: 'Step two.' });
    expect(gallery(next).items[1]!.caption).toBe('Step two.');
    expect(gallery(next).items[0]).toBe(gallery(doc).items[0]);
  });

  it('returns the same document when nothing changes', () => {
    const doc = sample();
    const was = gallery(doc).items[0]!;
    expect(patchImage(doc, 'b_so_3', { kind: 'gallery', index: 0 }, { caption: was.caption })).toBe(doc);
  });

  it('refuses a slot the block does not have', () => {
    const doc = sample();
    expect(() => patchImage(doc, 'b_re_2', { kind: 'before' }, { alt: 'x' })).toThrow(EditError);
    expect(() => patchImage(doc, 'b_so_3', { kind: 'gallery', index: 99 }, { alt: 'x' })).toThrow(EditError);
    expect(() => patchImage(doc, 'nope', { kind: 'figure' }, { alt: 'x' })).toThrow(EditError);
  });
});

describe('gallery images', () => {
  it('adds to the end, up to eight', () => {
    const doc = sample(); // four images
    const more = addGalleryImages(doc, 'b_so_3', [img('images/x.png'), img('images/y.png')]);
    expect(gallery(more).items.map((i) => i.src).slice(-2)).toEqual(['images/x.png', 'images/y.png']);
    expect(() => addGalleryImages(doc, 'b_so_3', [1, 2, 3, 4, 5].map((n) => img(`images/${n}.png`)))).toThrow(/at most 8/);
    expect(parseCaseStudy(addGalleryImages(doc, 'b_so_3', [1, 2, 3, 4].map((n) => img(`images/${n}.png`)))).ok).toBe(true);
  });

  it('removes one, down to three, and no further', () => {
    const doc = sample();
    const three = removeGalleryImage(doc, 'b_so_3', 0);
    expect(gallery(three).items).toHaveLength(3);
    expect(gallery(three).items[0]).toBe(gallery(doc).items[1]);
    expect(() => removeGalleryImage(three, 'b_so_3', 0)).toThrow(/at least 3/);
  });

  it('moves an image earlier or later, and does nothing at the edge', () => {
    const doc = sample();
    const names = (d: CaseStudyDoc) => gallery(d).items.map((i) => i.src);
    const down = moveGalleryImage(doc, 'b_so_3', 0, 'down');
    expect(names(down)).toEqual([names(doc)[1], names(doc)[0], names(doc)[2], names(doc)[3]]);
    expect(moveGalleryImage(doc, 'b_so_3', 0, 'up')).toBe(doc);
    expect(moveGalleryImage(doc, 'b_so_3', 3, 'down')).toBe(doc);
  });

  it('refuses blocks that are not galleries', () => {
    expect(() => removeGalleryImage(sample(), 'b_re_2', 0)).toThrow(/not a gallery/);
  });
});

describe('the hero image', () => {
  const hero = { ...img('images/hero-1.png'), fit: 'fit' as const, focus: { x: 50, y: 50 } };

  it('is added whole, and swapped without losing its crop or words', () => {
    let doc = setHero(newDocument('cs_1'), hero);
    doc = updateHero(doc, { fit: 'banner', focus: { x: 20, y: 70 }, alt: 'The home screen.', caption: 'Home.' });
    const swapped = updateHero(doc, { src: 'images/hero-2.png', width: 2400, height: 1200 });
    expect(swapped.frame.hero).toMatchObject({ src: 'images/hero-2.png', width: 2400, fit: 'banner', focus: { x: 20, y: 70 }, alt: 'The home screen.', caption: 'Home.' });
    expect(parseCaseStudy(swapped).ok).toBe(true);
  });
});

describe('which images a document uses', () => {
  it('lists the cover, the hero and every image block', () => {
    const paths = imagePaths(sample());
    expect(paths.has('images/hero.svg')).toBe(true);
    expect(paths.has('images/research-journey.svg')).toBe(true);
    expect(paths.size).toBe(9); // cover, hero, figure, before, after, four gallery images
  });

  it('is empty for a blank document', () => {
    expect(imagePaths(newDocument('cs_1')).size).toBe(0);
  });

  it('stops listing an image once its block is gone or replaced', () => {
    const replaced = patchImage(sample(), 'b_re_2', { kind: 'figure' }, { src: 'images/new.png', width: 1000, height: 500 });
    const paths = imagePaths(replaced);
    expect(paths.has('images/research-journey.svg')).toBe(false);
    expect(paths.has('images/new.png')).toBe(true);
  });
});
