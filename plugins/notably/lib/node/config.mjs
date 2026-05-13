import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse, stringify } from './frontmatter.mjs';
import { notablyRoot, configPath, ALL_DIRS } from './paths.mjs';
import { ensureDir } from './util.mjs';

const DEFAULT_CONFIG = [
  ['agent_auto_update', 'ask'],
  ['sessionstart', [
    ['show_todos', true],
    ['todo_priority_floor', 'none'],
    ['silent_scopes', []],
    ['cooldown_minutes', 0],
  ]],
  ['clean', [
    ['done_todo_age_days', 7],
    ['note_stale_days', 90],
  ]],
  ['defaults', [
    ['scope', []],
    ['priority', 'medium'],
  ]],
  ['fire_via_defaults', [
    ['reminder', ['sessionstart']],
  ]],
];

function nestedToFlatYAML(nested, indent) {
  const out = [];
  for (const [key, value] of nested) {
    if (Array.isArray(value) && value.length > 0 && Array.isArray(value[0]) && value[0].length === 2 && typeof value[0][0] === 'string') {
      out.push(`${' '.repeat(indent)}${key}:`);
      out.push(nestedToFlatYAML(value, indent + 2));
    } else {
      const valStr = Array.isArray(value)
        ? `[${value.map((v) => (typeof v === 'string' ? v : String(v))).join(', ')}]`
        : typeof value === 'boolean'
          ? (value ? 'true' : 'false')
          : String(value);
      out.push(`${' '.repeat(indent)}${key}: ${valStr}`);
    }
  }
  return out.join('\n');
}

export function bootstrap() {
  const root = notablyRoot();
  ensureDir(root);
  for (const d of ALL_DIRS) ensureDir(join(root, d));
  if (!existsSync(configPath())) {
    const yaml = nestedToFlatYAML(DEFAULT_CONFIG, 0) + '\n';
    writeFileSync(configPath(), yaml);
  }
}

function nestedGet(fields, path) {
  let current = fields;
  for (const segment of path) {
    if (!Array.isArray(current)) return undefined;
    const pair = current.find(([k]) => k === segment);
    if (!pair) return undefined;
    current = pair[1];
  }
  return current;
}

export function readConfig() {
  bootstrap();
  const raw = readFileSync(configPath(), 'utf8');
  const wrapped = '---\n' + raw + (raw.endsWith('\n') ? '' : '\n') + '---\n';
  const { fields } = parse(wrapped);
  return {
    agent_auto_update: nestedGet(fields, ['agent_auto_update']) ?? 'ask',
    sessionstart: {
      show_todos: nestedGet(fields, ['sessionstart', 'show_todos']) ?? true,
      todo_priority_floor: nestedGet(fields, ['sessionstart', 'todo_priority_floor']) ?? 'none',
      silent_scopes: nestedGet(fields, ['sessionstart', 'silent_scopes']) ?? [],
      cooldown_minutes: nestedGet(fields, ['sessionstart', 'cooldown_minutes']) ?? 0,
    },
    clean: {
      done_todo_age_days: nestedGet(fields, ['clean', 'done_todo_age_days']) ?? 7,
      note_stale_days: nestedGet(fields, ['clean', 'note_stale_days']) ?? 90,
    },
    defaults: {
      scope: nestedGet(fields, ['defaults', 'scope']) ?? [],
      priority: nestedGet(fields, ['defaults', 'priority']) ?? 'medium',
    },
    fire_via_defaults: {
      reminder: nestedGet(fields, ['fire_via_defaults', 'reminder']) ?? ['sessionstart'],
    },
  };
}
