import { listAll, archive as archiveItem, destroy, patchFields } from './item.mjs';
import { getField } from './frontmatter.mjs';
import { readConfig } from './config.mjs';
import { teardown as launchdTeardown } from './launchd.mjs';
import { teardown as scheduleTeardown } from './schedule.mjs';
import { nowISO } from './util.mjs';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function ageDays(iso, now) {
  if (!iso) return Infinity;
  return (now.getTime() - new Date(iso).getTime()) / MS_PER_DAY;
}

function firstLine(body) {
  return ((body || '').split('\n').find((l) => l.trim()) ?? '').trim();
}

function summary(item) {
  return {
    handle: getField(item.fields, 'handle'),
    type: getField(item.fields, 'type'),
    status: getField(item.fields, 'status'),
    priority: getField(item.fields, 'priority'),
    scope: getField(item.fields, 'scope') ?? [],
    body: firstLine(item.body),
  };
}

function teardownReminderFires(handle) {
  launchdTeardown(handle);
  scheduleTeardown(handle);
}

export function bulkDeleteDoneTodos() {
  const cfg = readConfig();
  const now = new Date();
  const cutoff = cfg.clean.done_todo_age_days;
  const items = listAll({ types: ['todo'], includeArchived: false });
  const deleted = [];
  for (const item of items) {
    if (getField(item.fields, 'status') !== 'done') continue;
    const created = getField(item.fields, 'created');
    if (ageDays(created, now) < cutoff) continue;
    const handle = getField(item.fields, 'handle');
    destroy(handle);
    deleted.push(handle);
  }
  return deleted;
}

export function listInactiveReminders() {
  const items = listAll({ types: ['reminder'], includeArchived: false });
  return items
    .filter((it) => getField(it.fields, 'status') === 'inactive')
    .map(summary);
}

export function listStaleNotes() {
  const cfg = readConfig();
  const now = new Date();
  const cutoff = cfg.clean.note_stale_days;
  const items = listAll({ types: ['note'], includeArchived: false });
  return items
    .filter((it) => !getField(it.fields, 'permanent'))
    .filter((it) => {
      const lastAccessed = getField(it.fields, 'last_accessed') ?? getField(it.fields, 'created');
      return ageDays(lastAccessed, now) >= cutoff;
    })
    .map(summary);
}

export function applyAction(handle, action) {
  switch (action) {
    case 'keep':
      return;
    case 'archive':
      teardownReminderFires(handle);
      archiveItem(handle);
      return;
    case 'delete':
      teardownReminderFires(handle);
      destroy(handle);
      return;
    case 'mark_permanent':
      patchFields(handle, { permanent: true, last_accessed: nowISO() });
      return;
    default:
      throw new Error(`unknown clean action: ${action}`);
  }
}
