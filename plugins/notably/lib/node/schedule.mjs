import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { readByHandle } from './item.mjs';
import { getField } from './frontmatter.mjs';
import { notablyRoot } from './paths.mjs';
import { ensureDir, FileLock } from './util.mjs';

function registryPath() {
  return join(notablyRoot(), 'schedule-registry.json');
}

function readRegistry() {
  if (!existsSync(registryPath())) return {};
  try { return JSON.parse(readFileSync(registryPath(), 'utf8')); } catch { return {}; }
}

function writeRegistry(reg) {
  ensureDir(notablyRoot());
  const tmp = registryPath() + '.tmp.' + process.pid;
  writeFileSync(tmp, JSON.stringify(reg, null, 2) + '\n');
  renameSync(tmp, registryPath());
}

function entryName(handle) {
  return `notably-${handle}`;
}

function scheduleAvailable() {
  if (process.env.NOTABLY_SKIP_SCHEDULE) return false;
  const r = spawnSync('claude', ['--version'], { stdio: 'ignore' });
  return r.status === 0;
}

export function register(handle) {
  const item = readByHandle(handle);
  if (!item) throw new Error(`unknown handle: ${handle}`);
  if (item.archived) return;
  const fireVia = getField(item.fields, 'fire_via') ?? [];
  if (!fireVia.includes('schedule')) return;
  const due = getField(item.fields, 'due');
  const recurrence = getField(item.fields, 'recurrence');
  if (!due) throw new Error(`reminder ${handle} has no due`);
  const lock = new FileLock(registryPath());
  lock.withLock(() => {
    const reg = readRegistry();
    reg[handle] = { name: entryName(handle), due, recurrence: recurrence || null };
    writeRegistry(reg);
  });
  if (!scheduleAvailable()) {
    process.stderr.write(`notably: schedule skill unavailable; recorded entry for ${handle} but did not invoke it.\n`);
    return;
  }
  // The `schedule` skill is a Claude-side capability. We record the intent in
  // our registry; the actual cron registration is performed by /schedule:create
  // when the user runs it interactively. We do not silently shell out to the
  // user's shell skill; the registry is the source of truth and surfacing
  // logic consults it.
}

export function teardown(handle) {
  const lock = new FileLock(registryPath());
  lock.withLock(() => {
    const reg = readRegistry();
    delete reg[handle];
    writeRegistry(reg);
  });
}

export function getRegistration(handle) {
  return readRegistry()[handle] || null;
}
