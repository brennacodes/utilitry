import { listAll, patchFields } from './item.mjs';
import { getField, setField } from './frontmatter.mjs';
import { readConfig, bootstrap } from './config.mjs';
import { nowISO, advanceISO, compareISO } from './util.mjs';
import { install as launchdInstall } from './launchd.mjs';
import { register as scheduleRegister } from './schedule.mjs';

const PRIORITY_RANK = { urgent: 0, high: 1, medium: 2, low: 3 };

function rank(p) { return PRIORITY_RANK[p] ?? 2; }

function cooldownActive(item, cooldownMinutes, now) {
  if (cooldownMinutes <= 0) return false;
  const history = getField(item.fields, 'fired_history') ?? [];
  const lastSurfaced = getField(item.fields, 'last_surfaced');
  const cutoffMs = now.getTime() - cooldownMinutes * 60 * 1000;
  if (lastSurfaced && new Date(lastSurfaced).getTime() >= cutoffMs) return true;
  for (const entry of history) {
    if (!entry || !entry.at || entry.via === 'missed') continue;
    if (new Date(entry.at).getTime() >= cutoffMs) return true;
  }
  return false;
}

function rearmSnoozed(item, now) {
  const status = getField(item.fields, 'status');
  if (status !== 'snoozed') return false;
  const wakeAt = getField(item.fields, 'wake_at');
  if (!wakeAt) return false;
  if (new Date(wakeAt).getTime() > now.getTime()) return false;
  const handle = getField(item.fields, 'handle');
  patchFields(handle, { status: 'active', wake_at: undefined });
  const fireVia = getField(item.fields, 'fire_via') ?? [];
  if (fireVia.includes('os')) launchdInstall(handle);
  if (fireVia.includes('schedule')) scheduleRegister(handle);
  return true;
}

function advanceMissedRecurring(item, now) {
  const handle = getField(item.fields, 'handle');
  const recurrence = getField(item.fields, 'recurrence');
  let due = getField(item.fields, 'due');
  if (!recurrence || !due) return;
  const nowMs = now.getTime();
  if (new Date(due).getTime() >= nowMs) return;
  const history = (getField(item.fields, 'fired_history') ?? []).slice();
  while (new Date(due).getTime() < nowMs) {
    history.push({ at: due, via: 'missed' });
    due = advanceISO(due, recurrence);
  }
  setField(item.fields, 'due', due);
  setField(item.fields, 'fired_history', history);
  patchFields(handle, { due, fired_history: history });
  const fireVia = getField(item.fields, 'fire_via') ?? [];
  if (fireVia.includes('os')) launchdInstall(handle);
  if (fireVia.includes('schedule')) scheduleRegister(handle);
}

function buildReminderRecord(item) {
  const handle = getField(item.fields, 'handle');
  const body = (item.body || '').split('\n').find((l) => l.trim()) ?? '';
  return {
    handle,
    body: body.trim(),
    priority: getField(item.fields, 'priority') ?? 'medium',
    scope: getField(item.fields, 'scope') ?? [],
    due: getField(item.fields, 'due') ?? null,
    blocked: false,
  };
}

function buildTodoRecord(item, todosByHandle) {
  const handle = getField(item.fields, 'handle');
  const body = (item.body || '').split('\n').find((l) => l.trim()) ?? '';
  const blockedBy = getField(item.fields, 'blocked_by') ?? [];
  let blocked = false;
  const blockerHandles = [];
  for (const h of blockedBy) {
    const blocker = todosByHandle[h];
    if (!blocker) continue;
    const status = getField(blocker.fields, 'status');
    if (status !== 'done') {
      blocked = true;
      blockerHandles.push(h);
    }
  }
  return {
    handle,
    body: body.trim(),
    priority: getField(item.fields, 'priority') ?? 'medium',
    scope: getField(item.fields, 'scope') ?? [],
    due: getField(item.fields, 'due') ?? null,
    blocked,
    blocked_by: blockerHandles.length > 0 ? blockerHandles : undefined,
  };
}

function emitYAML(value, indent = 0) {
  const pad = ' '.repeat(indent);
  if (Array.isArray(value)) {
    if (value.length === 0) return `${pad}[]`;
    return value.map((v) => `${pad}- ${emitInlineValue(v, indent + 2)}`).join('\n');
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).map(([k, v]) => {
      if (v === null || v === undefined) return `${pad}${k}: null`;
      if (Array.isArray(v) || (typeof v === 'object')) {
        return `${pad}${k}:\n${emitYAML(v, indent + 2)}`;
      }
      return `${pad}${k}: ${emitScalar(v)}`;
    }).join('\n');
  }
  return `${pad}${emitScalar(value)}`;
}

function emitInlineValue(v, indent) {
  if (v === null || v === undefined) return 'null';
  if (Array.isArray(v) || (typeof v === 'object')) {
    return Object.entries(v).map(([k, val], i) => {
      const valStr = Array.isArray(val) || (val && typeof val === 'object')
        ? '\n' + emitYAML(val, indent + 2)
        : ` ${emitScalar(val)}`;
      return i === 0 ? `${k}:${valStr}` : `${' '.repeat(indent)}${k}:${valStr}`;
    }).join('\n');
  }
  return emitScalar(v);
}

function emitScalar(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return String(v);
  const s = String(v);
  if (/[:#\n\r\t]/.test(s) || /^\s|\s$/.test(s) || /^(true|false|null)$/i.test(s) || /^-?\d/.test(s)) {
    return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  if (/[\[\]{},]/.test(s)) {
    return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  return s;
}

function emitArrayInline(arr) {
  return '[' + arr.map((v) => emitScalar(v)).join(', ') + ']';
}

function emitRecord(rec, indent) {
  const lines = [];
  const pad = ' '.repeat(indent);
  const dashPad = ' '.repeat(indent - 2);
  const entries = Object.entries(rec).filter(([, v]) => v !== undefined);
  entries.forEach(([k, v], i) => {
    const prefix = i === 0 ? `${dashPad}- ` : pad;
    if (Array.isArray(v)) {
      lines.push(`${prefix}${k}: ${emitArrayInline(v)}`);
    } else if (v === null || v === undefined) {
      lines.push(`${prefix}${k}: null`);
    } else {
      lines.push(`${prefix}${k}: ${emitScalar(v)}`);
    }
  });
  return lines.join('\n');
}

function emitBlock(reminders, todos, instructions) {
  const lines = ['```notably-surface'];
  if (reminders.length === 0) {
    lines.push('reminders: []');
  } else {
    lines.push('reminders:');
    for (const r of reminders) lines.push(emitRecord(r, 4));
  }
  if (todos.length === 0) {
    lines.push('todos: []');
  } else {
    lines.push('todos:');
    for (const t of todos) lines.push(emitRecord(t, 4));
  }
  lines.push('instructions: |');
  for (const il of instructions.split('\n')) lines.push(`  ${il}`);
  lines.push('```');
  return lines.join('\n');
}

const INSTRUCTIONS = `Offer the user an interactive flow via AskUserQuestion to act on these items.
Allowed actions: mark done (todos and reminders), snooze <duration> (reminders),
dismiss (skip surfacing for this session). Apply changes per the agent_auto_update policy.`;

export function surface() {
  bootstrap();
  const config = readConfig();
  const now = new Date();
  const reminders = listAll({ types: ['reminder'], includeArchived: false });
  const todos = listAll({ types: ['todo'], includeArchived: false });

  // Re-arm and advance reminders first (mutates files; we re-read after).
  for (const item of reminders) {
    rearmSnoozed(item, now);
  }
  // Re-read after re-arming so subsequent passes see fresh state.
  const reminders2 = listAll({ types: ['reminder'], includeArchived: false });
  for (const item of reminders2) {
    advanceMissedRecurring(item, now);
  }
  const reminders3 = listAll({ types: ['reminder'], includeArchived: false });

  const surfacedReminders = [];
  for (const item of reminders3) {
    const status = getField(item.fields, 'status');
    if (status !== 'active') continue;
    const fireVia = getField(item.fields, 'fire_via') ?? [];
    if (!fireVia.includes('sessionstart')) continue;
    const due = getField(item.fields, 'due');
    if (!due || new Date(due).getTime() > now.getTime()) continue;
    if (cooldownActive(item, config.sessionstart.cooldown_minutes, now)) continue;
    const scope = getField(item.fields, 'scope') ?? [];
    const silent = config.sessionstart.silent_scopes ?? [];
    if (scope.some((s) => silent.includes(s))) continue;
    surfacedReminders.push(buildReminderRecord(item));
    patchFields(getField(item.fields, 'handle'), { last_surfaced: nowISO() });
  }

  let surfacedTodos = [];
  if (config.sessionstart.show_todos) {
    const todosByHandle = {};
    for (const t of todos) todosByHandle[getField(t.fields, 'handle')] = t;
    const floor = config.sessionstart.todo_priority_floor;
    const floorRank = floor === 'none' ? Infinity : rank(floor);
    const silent = config.sessionstart.silent_scopes ?? [];
    for (const item of todos) {
      const status = getField(item.fields, 'status');
      if (status !== 'open') continue;
      const priority = getField(item.fields, 'priority') ?? 'medium';
      if (rank(priority) > floorRank) continue;
      const scope = getField(item.fields, 'scope') ?? [];
      if (scope.some((s) => silent.includes(s))) continue;
      surfacedTodos.push(buildTodoRecord(item, todosByHandle));
    }
    surfacedTodos.sort((a, b) => {
      if (a.blocked !== b.blocked) return a.blocked ? 1 : -1;
      const pa = rank(a.priority);
      const pb = rank(b.priority);
      if (pa !== pb) return pa - pb;
      return compareISO(a.due, b.due);
    });
  }
  surfacedReminders.sort((a, b) => {
    const pa = rank(a.priority);
    const pb = rank(b.priority);
    if (pa !== pb) return pa - pb;
    return compareISO(a.due, b.due);
  });

  if (surfacedReminders.length === 0 && surfacedTodos.length === 0) return '';
  return emitBlock(surfacedReminders, surfacedTodos, INSTRUCTIONS);
}
