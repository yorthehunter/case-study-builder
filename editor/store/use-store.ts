import { useSyncExternalStore } from 'react';
import { newDocument, parseCaseStudy } from '../../core';
import sampleJson from '../../sample-data/sample-case-study.json';
import { imageLibrary } from '../images/browser';
import { createDocumentStore, type StoreState } from './documents';
import { idbStorage, localLastOpened, localRescue } from './idb';

/** The one store for this page. */
export const store = createDocumentStore({
  storage: idbStorage(),
  lastOpened: localLastOpened,
  rescue: localRescue,
  onRemoved: (id) => void imageLibrary.forgetDocument(id),
  newId: () => `cs_${crypto.randomUUID()}`,
  blank: (id) => newDocument(id),
  example: (id) => {
    const parsed = parseCaseStudy(sampleJson);
    if (!parsed.ok) throw new Error(`The bundled example is invalid: ${parsed.issues[0]}`);
    return { ...parsed.doc, id };
  },
});

export function useStore(): StoreState {
  return useSyncExternalStore(store.subscribe, store.getState);
}
