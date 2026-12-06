import { describe, expect, it } from 'vitest';
import { loadSkin, SKIN_FAILED_CLASS } from './lazy-skin';

function freshDocument(): Document {
  return document.implementation.createHTMLDocument('skin');
}

function links(doc: Document): HTMLLinkElement[] {
  return Array.from(doc.head.querySelectorAll('link[rel="stylesheet"]'));
}

describe('loadSkin', () => {
  it('appends one relative stylesheet link per name', () => {
    const doc = freshDocument();
    void loadSkin(doc, 'pawnshop-skin');
    void loadSkin(doc, 'other-skin');
    expect(links(doc).map((link) => link.getAttribute('href'))).toEqual([
      'pawnshop-skin.css',
      'other-skin.css',
    ]);
  });

  it('never adds a second link for the same name and returns the same promise', () => {
    const doc = freshDocument();
    const first = loadSkin(doc, 'pawnshop-skin');
    const second = loadSkin(doc, 'pawnshop-skin');
    expect(second).toBe(first);
    expect(links(doc)).toHaveLength(1);
  });

  it('reuses a link that is already in the head', async () => {
    const doc = freshDocument();
    const present = doc.createElement('link');
    present.rel = 'stylesheet';
    present.setAttribute('href', 'pawnshop-skin.css');
    doc.head.appendChild(present);
    await expect(loadSkin(doc, 'pawnshop-skin')).resolves.toBeUndefined();
    expect(links(doc)).toEqual([present]);
  });

  it('resolves when the sheet loads and leaves the document unmarked', async () => {
    const doc = freshDocument();
    const done = loadSkin(doc, 'pawnshop-skin');
    links(doc)[0].dispatchEvent(new Event('load'));
    await expect(done).resolves.toBeUndefined();
    expect(doc.documentElement.classList.contains(SKIN_FAILED_CLASS)).toBe(false);
  });

  it('resolves when the sheet fails and marks the document', async () => {
    const doc = freshDocument();
    const done = loadSkin(doc, 'pawnshop-skin');
    links(doc)[0].dispatchEvent(new Event('error'));
    await expect(done).resolves.toBeUndefined();
    expect(doc.documentElement.classList.contains(SKIN_FAILED_CLASS)).toBe(true);
  });
});
