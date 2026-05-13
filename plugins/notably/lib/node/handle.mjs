import { handleSuffix } from './util.mjs';
import { readIndex, withIndexLock } from './index.mjs';

const HANDLE_RE = /^nt-[0-9a-v]{4,}$/;

export function isValidHandle(s) {
  return typeof s === 'string' && HANDLE_RE.test(s);
}

export function mint(reserveEntry) {
  return withIndexLock((idx) => {
    let width = 4;
    for (let attempt = 0; attempt < 9; attempt++) {
      if (attempt === 8) width = 5;
      const handle = 'nt-' + handleSuffix(width);
      if (!idx[handle]) {
        idx[handle] = reserveEntry;
        return handle;
      }
    }
    throw new Error('handle generation exhausted: 9 collisions');
  });
}

export function resolve(handle) {
  if (!isValidHandle(handle)) return null;
  const idx = readIndex();
  return idx[handle] || null;
}
