import { createContext, useContext } from 'react';

/** What the image forms need from the page: where each picture can be loaded from, and the quality notes for each. */
export interface ImageContextValue {
  /** Image path to the URL the browser loads it from. */
  urls: Map<string, string>;
  /** Notes about the picture, by the key the hints use: "hero", "b_3", "b_4:before", "b_5:2". */
  hints: Map<string, string[]>;
}

export const ImageContext = createContext<ImageContextValue>({ urls: new Map(), hints: new Map() });

export const useImageContext = () => useContext(ImageContext);

/** The key `hintsFor` uses for one picture of a block (see core/hints.ts). */
export const hintKey = (blockId: string, slot: { kind: 'figure' } | { kind: 'before' } | { kind: 'after' } | { kind: 'gallery'; index: number }) =>
  slot.kind === 'figure' ? blockId : slot.kind === 'gallery' ? `${blockId}:${slot.index}` : `${blockId}:${slot.kind}`;
