import { readFileSync, writeFileSync, renameSync, existsSync, unlinkSync, readdirSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { parse, stringify, getField, setField, deleteField } from './frontmatter.mjs';
import { notablyRoot, dirFor, SUBDIRS } from './paths.mjs';
import { ulid, slugify, nowISO, todayDateStr, ensureDir, FileLock } from './util.mjs';
import { mint, resolve } from './handle.mjs';
import { update as indexUpdate, remove as indexRemove, readIndex } from './index.mjs';

function chooseFilename(dir, slug) {
  const base = `${todayDateStr()}-${slug}`;
  let candidate = `${base}.md`;
  let n = 2;
  while (existsSync(join(dir, candidate))) {
    candidate = `${base}-${n}.md`;
    n++;
  }
  return candidate;
}

export function create({ type, body, frontmatter = {} }) {
  if (!['todo', 'reminder', 'note'].includes(type)) {
    throw new Error(`invalid type: ${type}`);
  }
  const kind = type + 's';
  const dir = dirFor(kind);
  ensureDir(dir);
  const id = ulid();
  const slug = slugify(body || frontmatter.body || 'untitled');
  const filename = chooseFilename(dir, slug);
  const relPath = `${kind}/${filename}`;
  const handle = mint({ path: relPath, archived: false });
  const fields = [
    ['id', id],
    ['handle', handle],
    ['type', type],
    ['created', nowISO()],
  ];
  for (const [k, v] of Object.entries(frontmatter)) {
    setField(fields, k, v);
  }
  const text = stringify(fields, body || '');
  writeFileSync(join(dir, filename), text);
  indexUpdate(handle, { path: relPath, archived: false });
  return { handle, id, path: join(dir, filename), relPath };
}

export function readByHandle(handle) {
  const entry = resolve(handle);
  if (!entry) return null;
  const full = join(notablyRoot(), entry.path);
  if (!existsSync(full)) return null;
  const text = readFileSync(full, 'utf8');
  const { fields, body } = parse(text);
  return { handle, path: full, relPath: entry.path, archived: entry.archived, fields, body, text };
}

export function writeFields(handle, fields, body) {
  const entry = resolve(handle);
  if (!entry) throw new Error(`unknown handle: ${handle}`);
  const full = join(notablyRoot(), entry.path);
  const lock = new FileLock(full);
  lock.withLock(() => {
    const text = stringify(fields, body || '');
    const tmp = full + '.tmp.' + process.pid;
    writeFileSync(tmp, text);
    renameSync(tmp, full);
  });
}

export function patchFields(handle, patches) {
  const item = readByHandle(handle);
  if (!item) throw new Error(`unknown handle: ${handle}`);
  for (const [k, v] of Object.entries(patches)) {
    if (v === undefined) deleteField(item.fields, k);
    else setField(item.fields, k, v);
  }
  writeFields(handle, item.fields, item.body);
  return item;
}

export function appendToArray(handle, field, value) {
  const item = readByHandle(handle);
  if (!item) throw new Error(`unknown handle: ${handle}`);
  const lock = new FileLock(item.path);
  lock.withLock(() => {
    const fresh = readFileSync(item.path, 'utf8');
    const { fields, body } = parse(fresh);
    const existing = getField(fields, field);
    const arr = Array.isArray(existing) ? existing.slice() : [];
    arr.push(value);
    setField(fields, field, arr);
    const text = stringify(fields, body || '');
    const tmp = item.path + '.tmp.' + process.pid;
    writeFileSync(tmp, text);
    renameSync(tmp, item.path);
  });
}

export function mutateFields(handle, mutate) {
  const item = readByHandle(handle);
  if (!item) throw new Error(`unknown handle: ${handle}`);
  const lock = new FileLock(item.path);
  let result;
  lock.withLock(() => {
    const fresh = readFileSync(item.path, 'utf8');
    const { fields, body } = parse(fresh);
    result = mutate(fields, body);
    const text = stringify(fields, body || '');
    const tmp = item.path + '.tmp.' + process.pid;
    writeFileSync(tmp, text);
    renameSync(tmp, item.path);
  });
  return result;
}

export function archive(handle) {
  const item = readByHandle(handle);
  if (!item) throw new Error(`unknown handle: ${handle}`);
  if (item.archived) return item;
  const type = getField(item.fields, 'type');
  const kind = type + 's';
  const archiveDir = dirFor(kind, { archived: true });
  ensureDir(archiveDir);
  const newRel = `archive/${kind}/${basename(item.path)}`;
  const newFull = join(notablyRoot(), newRel);
  renameSync(item.path, newFull);
  indexUpdate(handle, { path: newRel, archived: true });
  return { ...item, archived: true, path: newFull, relPath: newRel };
}

export function destroy(handle) {
  const item = readByHandle(handle);
  if (!item) return false;
  if (existsSync(item.path)) unlinkSync(item.path);
  indexRemove(handle);
  return true;
}

export function listAll({ types = ['todo', 'reminder', 'note'], includeArchived = false } = {}) {
  const root = notablyRoot();
  const items = [];
  const scan = (dir, archived) => {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.md')) continue;
      const full = join(dir, name);
      try {
        const text = readFileSync(full, 'utf8');
        const { fields, body } = parse(text);
        const type = getField(fields, 'type');
        if (!types.includes(type)) continue;
        items.push({
          handle: getField(fields, 'handle'),
          path: full,
          archived,
          fields,
          body,
        });
      } catch {
        process.stderr.write(`notably: skipping malformed file ${full}\n`);
      }
    }
  };
  for (const t of types) {
    scan(join(root, `${t}s`), false);
    if (includeArchived) scan(join(root, 'archive', `${t}s`), true);
  }
  return items;
}
