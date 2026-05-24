#!/usr/bin/env node
'use strict';

const fs = require('fs');
const { parseArgs } = require('node:util');
const { spawnSync } = require('child_process');
const paths = require('../../../scripts/lib/paths');
const { ensureFreshIndex } = require('../../../scripts/lib/index-rebuild');

function loadIndex(root) {
  const indexFile = paths.indexPath(root);
  if (!fs.existsSync(indexFile)) return {};
  const text = fs.readFileSync(indexFile, 'utf8').trim();
  if (!text) return {};
  return JSON.parse(text);
}

function toEntries(index) {
  return Object.keys(index)
    .sort()
    .map((slug) => ({ slug, ...index[slug] }));
}

function structuredFilter(entries, filters) {
  return entries.filter((e) => {
    for (const c of filters.categories) {
      if (!(e.categories || []).includes(c)) return false;
    }
    for (const t of filters.tags) {
      if (!(e.tags || []).includes(t)) return false;
    }
    for (const sub of filters.appliesWhen) {
      const needle = sub.toLowerCase();
      const found = (e.applies_when || []).some((aw) => aw.toLowerCase().includes(needle));
      if (!found) return false;
    }
    return true;
  });
}

function hasRipgrep() {
  if (process.env.BLINDSPOTS_NO_RG === '1') return false;
  const r = spawnSync('rg', ['--version'], { stdio: 'ignore' });
  return r.status === 0;
}

function ripgrepMatches(root, query) {
  const dir = paths.recordsDir(root);
  if (!fs.existsSync(dir)) return new Set();
  const r = spawnSync('rg', ['--files-with-matches', '--ignore-case', '--fixed-strings', query, dir], {
    encoding: 'utf8',
  });
  if (r.status !== 0 && r.status !== 1) {
    throw new Error(`rg failed: ${r.stderr || r.stdout || ''}`);
  }
  const set = new Set();
  const out = (r.stdout || '').split('\n').filter(Boolean);
  for (const line of out) {
    const m = line.match(/([^/\\]+)\.md$/);
    if (m) set.add(m[1]);
  }
  return set;
}

function builtinMatches(root, query) {
  const dir = paths.recordsDir(root);
  if (!fs.existsSync(dir)) return new Set();
  const needle = query.toLowerCase();
  const set = new Set();
  for (const filename of fs.readdirSync(dir)) {
    if (!filename.endsWith('.md')) continue;
    const text = fs.readFileSync(`${dir}/${filename}`, 'utf8');
    if (text.toLowerCase().includes(needle)) {
      set.add(filename.replace(/\.md$/, ''));
    }
  }
  return set;
}

function textFilter(entries, query, root) {
  const matchedSlugs = hasRipgrep()
    ? ripgrepMatches(root, query)
    : builtinMatches(root, query);
  return entries.filter((e) => matchedSlugs.has(e.slug));
}

function formatMatch(entry, root) {
  const head = `${entry.slug}  ${entry.name || ''}  -  ${entry.behavior || ''}`.replace(/\s+$/, '');
  const file = paths.recordPath(entry.slug, root);
  return `${head}\n  ${file}`;
}

function main() {
  const parsed = parseArgs({
    options: {
      category: { type: 'string', multiple: true },
      tag: { type: 'string', multiple: true },
      'applies-when': { type: 'string', multiple: true },
      text: { type: 'string' },
      all: { type: 'boolean', default: false },
    },
    strict: true,
    allowPositionals: false,
  });
  const v = parsed.values;
  const filters = {
    categories: v.category || [],
    tags: v.tag || [],
    appliesWhen: v['applies-when'] || [],
  };
  const text = typeof v.text === 'string' ? v.text : null;
  const all = !!v.all;
  const hasFilter = filters.categories.length > 0 || filters.tags.length > 0 || filters.appliesWhen.length > 0 || text !== null;
  if (!hasFilter && !all) {
    process.stderr.write('search requires at least one of --category, --tag, --applies-when, --text, or --all\n');
    return 1;
  }
  const root = paths.home();
  ensureFreshIndex(root);
  const index = loadIndex(root);
  let entries = toEntries(index);
  entries = structuredFilter(entries, filters);
  if (text !== null) {
    entries = textFilter(entries, text, root);
  }
  if (entries.length === 0) {
    process.stdout.write('no matches\n');
    return 0;
  }
  const blocks = entries.map((e) => formatMatch(e, root));
  process.stdout.write(blocks.join('\n\n') + '\n');
  return 0;
}

try {
  const code = main();
  process.exit(code);
} catch (err) {
  process.stderr.write(`blindspots:search error: ${err.message}\n`);
  process.exit(1);
}
