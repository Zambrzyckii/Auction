export const SKIN_FAILED_CLASS = 'lazy-skin-failed';

const loads = new WeakMap<Document, Map<string, Promise<void>>>();

export function loadSkin(doc: Document, name: string): Promise<void> {
  let byName = loads.get(doc);
  if (byName === undefined) {
    byName = new Map();
    loads.set(doc, byName);
  }
  const known = byName.get(name);
  if (known !== undefined) {
    return known;
  }
  if (doc.head.querySelector(`link[rel="stylesheet"][href="${name}.css"]`) !== null) {
    const existing = Promise.resolve();
    byName.set(name, existing);
    return existing;
  }
  const link = doc.createElement('link');
  const done = new Promise<void>((resolve) => {
    link.addEventListener('load', () => resolve());
    link.addEventListener('error', () => {
      doc.documentElement.classList.add(SKIN_FAILED_CLASS);
      resolve();
    });
  });
  link.rel = 'stylesheet';
  link.setAttribute('href', `${name}.css`);
  doc.head.appendChild(link);
  byName.set(name, done);
  return done;
}
