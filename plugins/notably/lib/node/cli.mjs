import { parseArgs } from 'node:util';
import { readConfig, bootstrap } from './config.mjs';
import { create, readByHandle, patchFields, listAll, archive as archiveItem, destroy, mutateFields } from './item.mjs';
import { resolve } from './handle.mjs';
import { rebuild } from './index.mjs';
import { nowISO, parseDateInput, compareISO, advanceISO } from './util.mjs';
import { getField, setField } from './frontmatter.mjs';
import { install as launchdInstall, teardown as launchdTeardown } from './launchd.mjs';
import { register as scheduleRegister, teardown as scheduleTeardown } from './schedule.mjs';
import { appendFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname } from 'node:path';
import { firedLogPath } from './paths.mjs';

const PRIORITY_ORDER = { urgent: 0, high: 1, medium: 2, low: 3 };
const VALID_PRIORITIES = ['urgent', 'high', 'medium', 'low'];
const VALID_FIRE_VIA = ['sessionstart', 'schedule', 'os'];
const VALID_RECURRENCE = ['daily', 'weekly', 'weekdays', 'monthly'];

function fail(msg, code = 1) {
  process.stderr.write(`notably: ${msg}\n`);
  process.exit(code);
}

function parseList(s) {
  if (!s) return [];
  return s.split(',').map((x) => x.trim()).filter((x) => x.length > 0);
}

function applyDefaults(args, config) {
  if (args.scope === undefined || args.scope.length === 0) args.scope = config.defaults.scope;
  if (args.priority === undefined) args.priority = config.defaults.priority;
}

function validatePriority(p) {
  if (!VALID_PRIORITIES.includes(p)) {
    fail(`invalid priority "${p}"; expected one of ${VALID_PRIORITIES.join(', ')}`);
  }
}

function priorityRank(p) {
  return PRIORITY_ORDER[p] ?? 2;
}

function cmdTodo(rest) {
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      scope: { type: 'string', multiple: true },
      tag: { type: 'string', multiple: true },
      priority: { type: 'string' },
      due: { type: 'string' },
      'blocked-by': { type: 'string', multiple: true },
    },
  });
  const body = positionals.join(' ').trim();
  if (!body) fail('todo requires a body');
  const cfg = readConfig();
  let scope = values.scope ?? [];
  if (scope.length === 0) scope = cfg.defaults.scope;
  const priority = values.priority ?? cfg.defaults.priority;
  validatePriority(priority);
  const due = values.due ? parseDateInput(values.due) : undefined;
  if (values.due && !due) fail(`could not parse --due value: ${values.due}`);
  const blockedBy = values['blocked-by'] ?? [];
  for (const h of blockedBy) {
    if (!resolve(h)) fail(`--blocked-by handle "${h}" does not resolve`);
  }
  const fm = {
    scope,
    tags: values.tag ?? [],
    priority,
    status: 'open',
  };
  if (due) fm.due = due;
  if (blockedBy.length > 0) fm.blocked_by = blockedBy;
  const created = create({ type: 'todo', body, frontmatter: fm });
  process.stdout.write(`Created todo ${created.handle} at ${created.relPath}\n`);
}

function cmdRemind(rest) {
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      scope: { type: 'string', multiple: true },
      tag: { type: 'string', multiple: true },
      priority: { type: 'string' },
      due: { type: 'string' },
      'fire-via': { type: 'string' },
      recurrence: { type: 'string' },
      'dismiss-on-fire': { type: 'boolean' },
    },
  });
  const body = positionals.join(' ').trim();
  if (!body) fail('remind requires a body');
  if (!values.due) fail('remind requires --due');
  const due = parseDateInput(values.due);
  if (!due) fail(`could not parse --due value: ${values.due}`);
  const cfg = readConfig();
  let scope = values.scope ?? [];
  if (scope.length === 0) scope = cfg.defaults.scope;
  const priority = values.priority ?? cfg.defaults.priority;
  validatePriority(priority);
  const fireVia = parseList(values['fire-via']);
  const finalFireVia = fireVia.length > 0 ? fireVia : cfg.fire_via_defaults.reminder;
  for (const f of finalFireVia) {
    if (!VALID_FIRE_VIA.includes(f)) {
      fail(`invalid fire-via "${f}"; expected one of ${VALID_FIRE_VIA.join(', ')}`);
    }
  }
  if (values.recurrence && !VALID_RECURRENCE.includes(values.recurrence)) {
    fail(`invalid recurrence "${values.recurrence}"; expected one of ${VALID_RECURRENCE.join(', ')}`);
  }
  const fm = {
    scope,
    tags: values.tag ?? [],
    priority,
    status: 'active',
    due,
    fire_via: finalFireVia,
  };
  if (values.recurrence) fm.recurrence = values.recurrence;
  if (values['dismiss-on-fire']) fm.dismiss_on_fire = true;
  const created = create({ type: 'reminder', body, frontmatter: fm });
  if (finalFireVia.includes('os')) launchdInstall(created.handle);
  if (finalFireVia.includes('schedule')) scheduleRegister(created.handle);
  process.stdout.write(`Created reminder ${created.handle} at ${created.relPath}\n`);
}

function cmdNote(rest) {
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      scope: { type: 'string', multiple: true },
      tag: { type: 'string', multiple: true },
      priority: { type: 'string' },
      permanent: { type: 'boolean' },
    },
  });
  const body = positionals.join(' ').trim();
  if (!body) fail('note requires a body');
  const cfg = readConfig();
  let scope = values.scope ?? [];
  if (scope.length === 0) scope = cfg.defaults.scope;
  const priority = values.priority ?? cfg.defaults.priority;
  validatePriority(priority);
  const fm = {
    scope,
    tags: values.tag ?? [],
    priority,
    last_accessed: nowISO(),
  };
  if (values.permanent) fm.permanent = true;
  const created = create({ type: 'note', body, frontmatter: fm });
  process.stdout.write(`Created note ${created.handle} at ${created.relPath}\n`);
}

function summaryLine(item) {
  const handle = getField(item.fields, 'handle');
  const type = getField(item.fields, 'type');
  const priority = getField(item.fields, 'priority') ?? 'medium';
  const status = getField(item.fields, 'status') ?? '-';
  const due = getField(item.fields, 'due');
  const scopes = getField(item.fields, 'scope') ?? [];
  const tags = getField(item.fields, 'tags') ?? [];
  const firstLine = (item.body || '').split('\n').find((l) => l.trim().length > 0) ?? '';
  const archivedMark = item.archived ? ' (archived)' : '';
  const dueMark = due ? ` due=${due}` : '';
  const scopeMark = scopes.length > 0 ? ` scope=${scopes.join(',')}` : '';
  const tagMark = tags.length > 0 ? ` tags=${tags.join(',')}` : '';
  return `${handle}  [${type}/${status}/${priority}]${dueMark}${scopeMark}${tagMark}${archivedMark}  ${firstLine.trim()}`;
}

function cmdList(rest) {
  const { values } = parseArgs({
    args: rest,
    options: {
      type: { type: 'string' },
      status: { type: 'string' },
      scope: { type: 'string' },
      tag: { type: 'string' },
      priority: { type: 'string' },
      'due-before': { type: 'string' },
      'due-after': { type: 'string' },
      'include-archived': { type: 'boolean' },
    },
  });
  bootstrap();
  const types = values.type ? [values.type] : ['todo', 'reminder', 'note'];
  for (const t of types) {
    if (!['todo', 'reminder', 'note'].includes(t)) fail(`invalid --type ${t}`);
  }
  const items = listAll({ types, includeArchived: !!values['include-archived'] });
  const filtered = items.filter((it) => {
    if (values.status) {
      const s = getField(it.fields, 'status');
      if (s !== values.status) return false;
    } else {
      const type = getField(it.fields, 'type');
      const s = getField(it.fields, 'status');
      if (type === 'todo' && s !== 'open') return false;
      if (type === 'reminder' && s !== 'active') return false;
    }
    if (values.scope) {
      const sc = getField(it.fields, 'scope') ?? [];
      if (!sc.includes(values.scope)) return false;
    }
    if (values.tag) {
      const t = getField(it.fields, 'tags') ?? [];
      if (!t.includes(values.tag)) return false;
    }
    if (values.priority) {
      if (getField(it.fields, 'priority') !== values.priority) return false;
    }
    if (values['due-before']) {
      const due = getField(it.fields, 'due');
      const cutoff = parseDateInput(values['due-before']);
      if (!due || compareISO(due, cutoff) >= 0) return false;
    }
    if (values['due-after']) {
      const due = getField(it.fields, 'due');
      const cutoff = parseDateInput(values['due-after']);
      if (!due || compareISO(due, cutoff) <= 0) return false;
    }
    return true;
  });
  filtered.sort((a, b) => {
    const pa = priorityRank(getField(a.fields, 'priority'));
    const pb = priorityRank(getField(b.fields, 'priority'));
    if (pa !== pb) return pa - pb;
    return compareISO(getField(a.fields, 'due'), getField(b.fields, 'due'));
  });
  if (filtered.length === 0) {
    process.stdout.write('No items match.\n');
    return;
  }
  for (const it of filtered) {
    process.stdout.write(summaryLine(it) + '\n');
  }
}

function cmdShow(rest) {
  const handle = rest[0];
  if (!handle) fail('show requires a handle');
  const item = readByHandle(handle);
  if (!item) fail(`unknown handle: ${handle}`);
  if (getField(item.fields, 'type') === 'note') {
    patchFields(handle, { last_accessed: nowISO() });
  }
  if (item.archived) process.stdout.write('(archived)\n');
  process.stdout.write(item.text);
  if (!item.text.endsWith('\n')) process.stdout.write('\n');
}

function cmdReference(rest) {
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: { 'with-frontmatter': { type: 'boolean' } },
  });
  const handle = positionals[0];
  if (!handle) fail('reference requires a handle');
  const item = readByHandle(handle);
  if (!item) fail(`unknown handle: ${handle}`);
  if (getField(item.fields, 'type') === 'note') {
    patchFields(handle, { last_accessed: nowISO() });
  }
  if (item.archived) process.stdout.write('(archived)\n');
  if (values['with-frontmatter']) {
    process.stdout.write(item.text);
  } else {
    process.stdout.write(item.body || '');
  }
  if (!(values['with-frontmatter'] ? item.text : item.body || '').endsWith('\n')) {
    process.stdout.write('\n');
  }
}

function cmdEdit(rest) {
  const handle = rest[0];
  if (!handle) fail('edit requires a handle');
  const item = readByHandle(handle);
  if (!item) fail(`unknown handle: ${handle}`);
  const editor = process.env.EDITOR || process.env.VISUAL || 'vi';
  // Snapshot for reconciliation comparison.
  const before = {
    due: getField(item.fields, 'due'),
    fire_via: getField(item.fields, 'fire_via'),
    recurrence: getField(item.fields, 'recurrence'),
    status: getField(item.fields, 'status'),
    dismiss_on_fire: getField(item.fields, 'dismiss_on_fire'),
    type: getField(item.fields, 'type'),
    wake_at: getField(item.fields, 'wake_at'),
  };
  const result = spawnSync(editor, [item.path], { stdio: 'inherit' });
  if (result.status !== 0) fail(`editor exited with status ${result.status}`);
  const post = readByHandle(handle);
  if (!post) fail('item disappeared after edit');
  const after = {
    due: getField(post.fields, 'due'),
    fire_via: getField(post.fields, 'fire_via'),
    recurrence: getField(post.fields, 'recurrence'),
    status: getField(post.fields, 'status'),
    dismiss_on_fire: getField(post.fields, 'dismiss_on_fire'),
    type: getField(post.fields, 'type'),
    wake_at: getField(post.fields, 'wake_at'),
  };
  reconcile(handle, before, after);
  process.stdout.write(`Edited ${handle}\n`);
  if (getField(post.fields, 'type') === 'note') {
    patchFields(handle, { last_accessed: nowISO() });
  }
}

function reconcile(handle, before, after) {
  if (after.type !== 'reminder') return;
  const post = readByHandle(handle);
  if (!post || post.archived) return;
  // If previously snoozed, cancel snooze: status -> active, clear wake_at.
  if (before.status === 'snoozed') {
    patchFields(handle, { status: 'active', wake_at: undefined });
  }
  const reminderFieldsChanged =
    JSON.stringify(before.due) !== JSON.stringify(after.due) ||
    JSON.stringify(before.fire_via) !== JSON.stringify(after.fire_via) ||
    before.recurrence !== after.recurrence ||
    before.status !== after.status ||
    before.dismiss_on_fire !== after.dismiss_on_fire;
  if (!reminderFieldsChanged) return;
  const beforeVias = new Set(before.fire_via ?? []);
  const afterVias = new Set(after.fire_via ?? []);
  for (const v of beforeVias) {
    if (!afterVias.has(v)) tearDownVia(handle, v);
  }
  for (const v of afterVias) {
    setUpVia(handle, v);
  }
}

function tearDownVia(handle, via) {
  if (via === 'os') launchdTeardown(handle);
  else if (via === 'schedule') scheduleTeardown(handle);
}

function setUpVia(handle, via) {
  if (via === 'os') launchdInstall(handle);
  else if (via === 'schedule') scheduleRegister(handle);
}

function cmdRebuildIndex() {
  rebuild();
  process.stdout.write('index rebuilt.\n');
}

async function cmdCleanScan(rest) {
  const { bulkDeleteDoneTodos, listInactiveReminders, listStaleNotes } = await import('./clean.mjs');
  const { values } = parseArgs({
    args: rest,
    options: {
      pass: { type: 'string' },
    },
  });
  const pass = values.pass || 'all';
  const out = {};
  if (pass === 'all' || pass === 'todos') {
    out.deleted_done_todos = bulkDeleteDoneTodos();
  }
  if (pass === 'all' || pass === 'reminders') {
    out.inactive_reminders = listInactiveReminders();
  }
  if (pass === 'all' || pass === 'notes') {
    out.stale_notes = listStaleNotes();
  }
  process.stdout.write(JSON.stringify(out, null, 2) + '\n');
}

async function cmdCleanApply(rest) {
  const { applyAction } = await import('./clean.mjs');
  const handle = rest[0];
  const action = rest[1];
  if (!handle || !action) fail('clean-apply requires handle and action');
  applyAction(handle, action);
  process.stdout.write(`Applied ${action} to ${handle}\n`);
}

function cmdArchive(rest) {
  const handle = rest[0];
  if (!handle) fail('archive requires a handle');
  archiveItem(handle);
  process.stdout.write(`Archived ${handle}\n`);
}

function cmdDestroy(rest) {
  const handle = rest[0];
  if (!handle) fail('destroy requires a handle');
  destroy(handle);
  process.stdout.write(`Destroyed ${handle}\n`);
}

async function cmdSurface() {
  const { surface } = await import('./surface.mjs');
  const block = surface();
  if (block) process.stdout.write(block + '\n');
}

function cmdFire(rest) {
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: { notify: { type: 'boolean' } },
  });
  const handle = positionals[0];
  const via = positionals[1];
  if (!handle || !via) fail('fire requires handle and via');
  const item = readByHandle(handle);
  if (!item) fail(`unknown handle: ${handle}`);
  if (getField(item.fields, 'type') !== 'reminder') return;
  const now = nowISO();
  const bodyLine = firstBodyLine(item.body);
  // Append history + advance/dismiss atomically under the item's lock so two
  // concurrent fires cannot both read the same `due` and clobber each other.
  const result = mutateFields(handle, (fields) => {
    const history = (getField(fields, 'fired_history') ?? []).slice();
    history.push({ at: now, via });
    setField(fields, 'fired_history', history);
    const recurrence = getField(fields, 'recurrence');
    const fireVia = getField(fields, 'fire_via') ?? [];
    if (recurrence) {
      const next = advanceISO(getField(fields, 'due'), recurrence);
      setField(fields, 'due', next);
      return { mode: 'recurring', fireVia };
    }
    const dismissOnFire = !!getField(fields, 'dismiss_on_fire');
    const remainingOther = fireVia.filter((v) => v !== via);
    if (dismissOnFire || remainingOther.length === 0) {
      setField(fields, 'status', 'inactive');
      return { mode: 'dismissed', fireVia };
    }
    return { mode: 'continue', fireVia };
  });
  appendFiredLog({ at: now, handle, via, body: bodyLine });
  if (values.notify) notifyDesktop(handle, bodyLine);
  if (result.mode === 'recurring') {
    if (result.fireVia.includes('os')) launchdInstall(handle);
    if (result.fireVia.includes('schedule')) scheduleRegister(handle);
  } else if (result.mode === 'dismissed') {
    if (via === 'os') launchdTeardown(handle);
    if (via === 'schedule') scheduleTeardown(handle);
  }
}

function firstBodyLine(body) {
  return ((body || '').split('\n').find((l) => l.trim()) ?? '').trim();
}

function appendFiredLog(entry) {
  try {
    mkdirSync(dirname(firedLogPath()), { recursive: true });
    appendFileSync(firedLogPath(), JSON.stringify(entry) + '\n');
  } catch { /* tolerate */ }
}

function notifyDesktop(handle, body) {
  if (process.env.NOTABLY_SKIP_NOTIFY) return;
  const escape = (s) => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const script = `display notification "${escape(body)}" with title "notably: ${escape(handle)}"`;
  try {
    spawnSync('osascript', ['-e', script], { stdio: 'ignore' });
  } catch { /* tolerate */ }
}

const COMMANDS = {
  todo: cmdTodo,
  remind: cmdRemind,
  note: cmdNote,
  list: cmdList,
  show: cmdShow,
  reference: cmdReference,
  edit: cmdEdit,
  surface: cmdSurface,
  fire: cmdFire,
  'clean-scan': cmdCleanScan,
  'clean-apply': cmdCleanApply,
  'rebuild-index': cmdRebuildIndex,
  archive: cmdArchive,
  destroy: cmdDestroy,
};

const [, , subcommand, ...rest] = process.argv;
if (!subcommand || !COMMANDS[subcommand]) {
  process.stderr.write(`notably: unknown subcommand "${subcommand ?? ''}"\n`);
  process.stderr.write(`subcommands: ${Object.keys(COMMANDS).join(', ')}\n`);
  process.exit(2);
}
try {
  COMMANDS[subcommand](rest);
} catch (err) {
  process.stderr.write(`notably ${subcommand}: ${err.message}\n`);
  process.exit(1);
}
