import { existsSync, readFileSync, writeFileSync, readdirSync, statSync, renameSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse, getField } from './frontmatter.mjs';
import { notablyRoot, indexPath, SUBDIRS } from './paths.mjs';
import { FileLock, ensureDir } from './util.mjs';
import { bootstrap } from './config.mjs';

function readJSON(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    return null;
  }
}

function writeAtomic(path, data) {
  ensureDir(notablyRoot());
  const tmp = path + '.tmp.' + process.pid;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
}

function scanDir(dir, relRoot) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) continue;
    if (!name.endsWith('.md')) continue;
    out.push({ full, rel: relative(relRoot, full) });
  }
  return out;
}

export function rebuild() {
  bootstrap();
  const root = notablyRoot();
  const result = {};
  for (const sub of SUBDIRS) {
    for (const file of scanDir(join(root, sub), root)) {
      readFileAndIndex(file, result, false);
    }
  }
  for (const sub of SUBDIRS) {
    for (const file of scanDir(join(root, 'archive', sub), root)) {
      readFileAndIndex(file, result, true);
    }
  }
  writeAtomic(indexPath(), JSON.stringify(result, null, 2) + '\n');
  return result;
}

function readFileAndIndex(file, result, archived) {
  try {
    const text = readFileSync(file.full, 'utf8');
    const { fields } = parse(text);
    const handle = getField(fields, 'handle');
    if (typeof handle === 'string' && handle.startsWith('nt-')) {
      result[handle] = { path: file.rel, archived };
    }
  } catch {
    /* skip */
  }
}

function indexStale() {
  const idx = indexPath();
  if (!existsSync(idx)) return true;
  const idxMtime = statSync(idx).mtimeMs;
  const root = notablyRoot();
  for (const sub of SUBDIRS) {
    const d = join(root, sub);
    if (!existsSync(d)) continue;
    for (const name of readdirSync(d)) {
      if (!name.endsWith('.md')) continue;
      if (statSync(join(d, name)).mtimeMs > idxMtime) return true;
    }
    const a = join(root, 'archive', sub);
    if (!existsSync(a)) continue;
    for (const name of readdirSync(a)) {
      if (!name.endsWith('.md')) continue;
      if (statSync(join(a, name)).mtimeMs > idxMtime) return true;
    }
  }
  return false;
}

export function ensureFresh() {
  if (indexStale()) rebuild();
}

export function readIndex() {
  ensureFresh();
  return readJSON(indexPath()) || {};
}

export function lookup(handle) {
  const idx = readIndex();
  return idx[handle];
}

export function update(handle, entry) {
  const lock = new FileLock(indexPath());
  lock.withLock(() => {
    const idx = readJSON(indexPath()) || {};
    idx[handle] = entry;
    writeAtomic(indexPath(), JSON.stringify(idx, null, 2) + '\n');
  });
}

export function remove(handle) {
  const lock = new FileLock(indexPath());
  lock.withLock(() => {
    const idx = readJSON(indexPath()) || {};
    delete idx[handle];
    writeAtomic(indexPath(), JSON.stringify(idx, null, 2) + '\n');
  });
}

export function withIndexLock(fn) {
  const lock = new FileLock(indexPath());
  return lock.withLock(() => {
    const idx = readJSON(indexPath()) || {};
    const result = fn(idx);
    writeAtomic(indexPath(), JSON.stringify(idx, null, 2) + '\n');
    return result;
  });
}
