/**
 * Update the preview page in place instead of reloading it.
 *
 * Reloading the iframe on every keystroke resets the scroll position, flashes,
 * and re-fetches every image. Instead the new article is compared with the one
 * on screen and only what differs is changed: a typed letter changes one text
 * node, and images that did not change are never touched.
 *
 * `morph(target, source)` makes `target` equal to `source`. Getting the pairing
 * of old and new nodes wrong would only make it do more work, never produce a
 * different result; `isEqualNode` against a fresh render is how that is checked.
 */

/** Attributes the reader's own interactions change on the page, so an update must leave them alone. */
const OWNED_BY_PAGE = new Map<string, Set<string>>([['DETAILS', new Set(['open'])]]);

function syncAttributes(target: Element, source: Element) {
  const skip = OWNED_BY_PAGE.get(target.tagName);
  for (const { name } of Array.from(target.attributes)) {
    if (!source.hasAttribute(name) && !skip?.has(name)) target.removeAttribute(name);
  }
  for (const { name, value } of Array.from(source.attributes)) {
    if (skip?.has(name)) continue;
    if (target.getAttribute(name) !== value) target.setAttribute(name, value);
  }
}

/** Whether `have` can be updated into `want` rather than replaced. Elements need the same tag and the same id. */
function compatible(have: Node, want: Node): boolean {
  if (have.nodeType !== want.nodeType) return false;
  if (have.nodeType !== 1) return true;
  const a = have as Element;
  const b = want as Element;
  return a.tagName === b.tagName && a.getAttribute('id') === b.getAttribute('id');
}

function morphNode(have: Node, want: Node) {
  if (have.nodeType === 1) {
    syncAttributes(have as Element, want as Element);
    morphChildren(have as Element, want as Element);
  } else if (have.nodeValue !== want.nodeValue) {
    have.nodeValue = want.nodeValue;
  }
}

function morphChildren(target: Element, source: Element) {
  const doc = target.ownerDocument;
  const wanted = Array.from(source.childNodes);
  for (let i = 0; i < wanted.length; i++) {
    const want = wanted[i]!;
    const have = target.childNodes[i] ?? null;
    if (!have) {
      target.appendChild(doc.importNode(want, true));
    } else if (compatible(have, want)) {
      morphNode(have, want);
    } else {
      // An element with an id (a section) that moved: bring the existing one here rather than rebuilding it.
      const id = want.nodeType === 1 ? (want as Element).getAttribute('id') : null;
      let found: Node | null = null;
      if (id) {
        for (let j = i + 1; j < target.childNodes.length; j++) {
          const c = target.childNodes[j]!;
          if (compatible(c, want)) {
            found = c;
            break;
          }
        }
      }
      if (found) {
        target.insertBefore(found, have);
        morphNode(found, want);
      } else {
        target.insertBefore(doc.importNode(want, true), have);
      }
    }
  }
  while (target.childNodes.length > wanted.length) target.lastChild!.remove();
}

export function morph(target: Element, source: Element) {
  morphNode(target, source);
}
