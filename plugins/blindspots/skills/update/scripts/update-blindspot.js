#!/usr/bin/env node
'use strict';

const { parseArgs } = require('node:util');
const record = require('../../../scripts/lib/record');
const { invalidCategories } = require('../../../scripts/lib/categories');
const { rebuildAll } = require('../../../scripts/lib/index-rebuild');
const paths = require('../../../scripts/lib/paths');

function splitList(value, separator) {
  if (value === undefined || value === null) return null;
  if (value === '') return [];
  return value
    .split(separator)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function uniq(arr) {
  const seen = new Set();
  const out = [];
  for (const v of arr) {
    if (!seen.has(v)) {
      seen.add(v);
      out.push(v);
    }
  }
  return out;
}

function main() {
  const parsed = parseArgs({
    options: {
      slug: { type: 'string' },
      name: { type: 'string' },
      behavior: { type: 'string' },
      signal: { type: 'string' },
      mitigation: { type: 'string' },
      'set-categories': { type: 'string' },
      'set-tags': { type: 'string' },
      'set-applies-when': { type: 'string' },
      'add-tag': { type: 'string', multiple: true },
      'remove-tag': { type: 'string', multiple: true },
      'add-category': { type: 'string', multiple: true },
      'remove-category': { type: 'string', multiple: true },
      'user-intervention-required': { type: 'string' },
    },
    strict: true,
    allowPositionals: false,
  });
  const v = parsed.values;
  const slug = v.slug;
  if (!slug || !slug.trim()) {
    process.stderr.write('--slug is required\n');
    return 1;
  }
  const root = paths.home();

  let existing;
  try {
    existing = record.readRecord(slug, root);
  } catch (err) {
    if (err && err.code === 'ENOENT') {
      process.stderr.write(`record not found: ${slug}\n`);
      return 1;
    }
    throw err;
  }

  const fields = { ...existing.fields };
  fields.categories = Array.isArray(fields.categories) ? [...fields.categories] : [];
  fields.tags = Array.isArray(fields.tags) ? [...fields.tags] : [];
  fields.applies_when = Array.isArray(fields.applies_when) ? [...fields.applies_when] : [];
  fields.user_intervention_required = fields.user_intervention_required === true;
  const sections = record.parseBody(existing.body);
  for (const s of record.SECTION_ORDER) {
    if (!(s in sections)) sections[s] = '';
  }

  const changed = [];

  if (typeof v.name === 'string' && v.name.trim() && v.name !== fields.name) {
    fields.name = v.name;
    changed.push('name');
  }

  if (typeof v.behavior === 'string') {
    sections.Behavior = v.behavior;
    changed.push('behavior');
  }
  if (typeof v.signal === 'string') {
    sections.Signal = v.signal;
    changed.push('signal');
  }
  if (typeof v.mitigation === 'string') {
    sections.Mitigation = v.mitigation;
    changed.push('mitigation');
  }

  if (typeof v['set-categories'] === 'string') {
    fields.categories = splitList(v['set-categories'], ',');
    changed.push('categories');
  }
  if (typeof v['set-tags'] === 'string') {
    fields.tags = splitList(v['set-tags'], ',');
    changed.push('tags');
  }
  if (typeof v['set-applies-when'] === 'string') {
    fields.applies_when = splitList(v['set-applies-when'], ';');
    changed.push('applies_when');
  }

  if (typeof v['user-intervention-required'] === 'string') {
    const raw = v['user-intervention-required'];
    if (raw !== 'true' && raw !== 'false') {
      process.stderr.write(`--user-intervention-required must be "true" or "false"; got "${raw}"\n`);
      return 1;
    }
    const next = raw === 'true';
    if (next !== fields.user_intervention_required) {
      fields.user_intervention_required = next;
      changed.push('user_intervention_required');
    }
  }

  const addTags = v['add-tag'] || [];
  const removeTags = v['remove-tag'] || [];
  const addCats = v['add-category'] || [];
  const removeCats = v['remove-category'] || [];

  if (addTags.length > 0) {
    const before = fields.tags.length;
    fields.tags = uniq([...fields.tags, ...addTags]);
    if (fields.tags.length !== before && !changed.includes('tags')) changed.push('tags');
  }
  if (removeTags.length > 0) {
    const set = new Set(removeTags);
    const before = fields.tags.length;
    fields.tags = fields.tags.filter((t) => !set.has(t));
    if (fields.tags.length !== before && !changed.includes('tags')) changed.push('tags');
  }
  if (addCats.length > 0) {
    const before = fields.categories.length;
    fields.categories = uniq([...fields.categories, ...addCats]);
    if (fields.categories.length !== before && !changed.includes('categories')) changed.push('categories');
  }
  if (removeCats.length > 0) {
    const set = new Set(removeCats);
    const before = fields.categories.length;
    fields.categories = fields.categories.filter((c) => !set.has(c));
    if (fields.categories.length !== before && !changed.includes('categories')) changed.push('categories');
  }

  if (fields.categories.length === 0) {
    process.stderr.write('categories must not be empty\n');
    return 1;
  }
  const bad = invalidCategories(fields.categories);
  if (bad.length > 0) {
    process.stderr.write(`invalid categories: ${bad.join(', ')}\n`);
    return 1;
  }

  const fieldErrors = record.validateFields(fields);
  if (fieldErrors.length > 0) {
    process.stderr.write(`invalid record: ${fieldErrors.join('; ')}\n`);
    return 1;
  }

  record.writeRecord(slug, fields, sections, root, { overwrite: true });
  rebuildAll(root);

  if (changed.length === 0) {
    process.stdout.write(`${slug} updated\nno fields changed\n`);
    return 0;
  }
  const uniqueChanged = uniq(changed);
  process.stdout.write(`${slug} updated\nchanged: ${uniqueChanged.join(', ')}\n`);
  return 0;
}

try {
  const code = main();
  process.exit(code);
} catch (err) {
  process.stderr.write(`blindspots:update error: ${err.message}\n`);
  process.exit(1);
}
