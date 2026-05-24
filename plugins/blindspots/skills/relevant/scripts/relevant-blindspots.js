#!/usr/bin/env node
'use strict';

const fs = require('fs');
const { parseArgs } = require('node:util');
const paths = require('../../../scripts/lib/paths');
const { ensureFreshIndex } = require('../../../scripts/lib/index-rebuild');

function parseCliArgs(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      keyword: { type: 'string', multiple: true },
    },
    strict: true,
  });
  return values;
}

function main() {
  const args = parseCliArgs(process.argv.slice(2));
  const keywords = Array.isArray(args.keyword) ? args.keyword : [];
  if (keywords.length === 0) {
    process.stderr.write('relevant: at least one --keyword is required\n');
    process.exit(1);
  }

  const normalized = keywords.map((k) => k.trim().toLowerCase()).filter((k) => k.length > 0);
  if (normalized.length === 0) {
    process.stderr.write('relevant: at least one --keyword is required\n');
    process.exit(1);
  }

  const root = paths.home();
  ensureFreshIndex(root);
  const indexFile = paths.indexPath(root);
  if (!fs.existsSync(indexFile)) {
    process.stdout.write('no matching blindspots\n');
    return;
  }
  let index;
  try {
    index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
  } catch (e) {
    process.stderr.write(`relevant: failed to read index: ${e.message}\n`);
    process.exit(1);
  }
  const slugs = Object.keys(index).sort();
  if (slugs.length === 0) {
    process.stdout.write('no matching blindspots\n');
    return;
  }

  const keywordSet = new Set(normalized);
  const matched = [];
  for (const slug of slugs) {
    const entry = index[slug];
    const tags = (entry.tags || []).map((t) => String(t).toLowerCase());
    const categories = (entry.categories || []).map((c) => String(c).toLowerCase());
    const haystack = new Set([...tags, ...categories]);
    let hit = false;
    for (const kw of keywordSet) {
      if (haystack.has(kw)) { hit = true; break; }
    }
    if (hit) matched.push(slug);
  }

  if (matched.length === 0) {
    process.stdout.write('no matching blindspots\n');
    return;
  }

  for (const slug of matched) {
    const file = paths.recordPath(slug, root);
    const text = fs.readFileSync(file, 'utf8');
    process.stdout.write(`=== ${slug} ===\n`);
    process.stdout.write(text);
    if (!text.endsWith('\n')) process.stdout.write('\n');
    process.stdout.write('\n');
  }
}

try {
  main();
} catch (e) {
  process.stderr.write(`relevant: ${e.message}\n`);
  process.exit(1);
}
