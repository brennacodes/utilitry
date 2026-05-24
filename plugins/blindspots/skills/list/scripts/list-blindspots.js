#!/usr/bin/env node
'use strict';

const fs = require('fs');
const { parseArgs } = require('node:util');
const paths = require('../../../scripts/lib/paths');
const { ensureFreshIndex } = require('../../../scripts/lib/index-rebuild');

function loadIndex(root) {
  const indexFile = paths.indexPath(root);
  if (!fs.existsSync(indexFile)) return null;
  const text = fs.readFileSync(indexFile, 'utf8').trim();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error(`failed to parse ${indexFile}: ${err.message}`);
  }
}

function toEntries(index) {
  return Object.keys(index)
    .sort()
    .map((slug) => ({ slug, ...index[slug] }));
}

function matches(entry, filters) {
  for (const category of filters.categories) {
    if (!(entry.categories || []).includes(category)) return false;
  }
  for (const tag of filters.tags) {
    if (!(entry.tags || []).includes(tag)) return false;
  }
  return true;
}

function padRight(s, n) {
  const str = String(s);
  if (str.length >= n) return str;
  return str + ' '.repeat(n - str.length);
}

function formatTable(rows) {
  const headers = ['slug', 'name', 'categories', 'tags', 'user_intervention_required'];
  const widths = headers.map((h) => h.length);
  for (const row of rows) {
    for (let i = 0; i < headers.length; i++) {
      const cell = row[i] == null ? '' : String(row[i]);
      if (cell.length > widths[i]) widths[i] = cell.length;
    }
  }
  const lines = [];
  const sep = '  ';
  lines.push(headers.map((h, i) => padRight(h, widths[i])).join(sep).replace(/\s+$/, ''));
  for (const row of rows) {
    const cells = row.map((c, i) => padRight(c == null ? '' : String(c), widths[i]));
    lines.push(cells.join(sep).replace(/\s+$/, ''));
  }
  return lines.join('\n');
}

function main() {
  const { values } = parseArgs({
    options: {
      category: { type: 'string', multiple: true },
      tag: { type: 'string', multiple: true },
    },
    strict: true,
    allowPositionals: false,
  });
  const filters = {
    categories: values.category || [],
    tags: values.tag || [],
  };
  const root = paths.home();
  ensureFreshIndex(root);
  const index = loadIndex(root);
  if (index === null || Object.keys(index).length === 0) {
    process.stdout.write('no blindspots recorded\n');
    return 0;
  }
  const entries = toEntries(index).filter((e) => matches(e, filters));
  if (entries.length === 0) {
    process.stdout.write('no matches\n');
    return 0;
  }
  const rows = entries.map((e) => [
    e.slug,
    e.name || '',
    (e.categories || []).join(','),
    (e.tags || []).join(','),
    e.user_intervention_required === true ? 'true' : 'false',
  ]);
  process.stdout.write(formatTable(rows) + '\n');
  return 0;
}

try {
  const code = main();
  process.exit(code);
} catch (err) {
  process.stderr.write(`blindspots:list error: ${err.message}\n`);
  process.exit(1);
}
