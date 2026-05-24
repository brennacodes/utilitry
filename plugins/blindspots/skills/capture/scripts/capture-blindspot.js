#!/usr/bin/env node
'use strict';

const { parseArgs } = require('node:util');
const paths = require('../../../scripts/lib/paths');
const record = require('../../../scripts/lib/record');
const indexRebuild = require('../../../scripts/lib/index-rebuild');
const { CATEGORIES } = require('../../../scripts/lib/categories');

const IMPERATIVE_PREFIXES = ["don't", 'do not', 'avoid', 'never'];

function startsWithImperative(text) {
  if (typeof text !== 'string') return false;
  const lower = text.trim().toLowerCase();
  return IMPERATIVE_PREFIXES.some((p) => lower === p || lower.startsWith(p + ' '));
}

function fail(message, code) {
  process.stderr.write(`error: ${message}\n`);
  process.exit(code);
}

function parseBool(value, flag) {
  if (value === 'true') return true;
  if (value === 'false') return false;
  fail(`${flag} must be "true" or "false"; got "${value}"`, 1);
  return false;
}

function parseCli(argv) {
  const options = {
    name: { type: 'string' },
    behavior: { type: 'string' },
    signal: { type: 'string' },
    mitigation: { type: 'string' },
    category: { type: 'string', multiple: true },
    tag: { type: 'string', multiple: true },
    'applies-when': { type: 'string', multiple: true },
    'user-intervention-required': { type: 'string' },
    force: { type: 'boolean', default: false },
  };
  try {
    return parseArgs({ args: argv, options, strict: true, allowPositionals: false });
  } catch (e) {
    fail(`invalid arguments: ${e.message}`, 1);
    return null;
  }
}

function validate(values) {
  const errors = [];
  if (!values.name || !values.name.trim()) errors.push('missing required field: name');
  if (!values.behavior || !values.behavior.trim()) errors.push('missing required field: behavior');
  if (!values.signal || !values.signal.trim()) errors.push('missing required field: signal');
  if (!values.mitigation || !values.mitigation.trim()) errors.push('missing required field: mitigation');
  const categories = values.category || [];
  if (categories.length === 0) {
    errors.push('missing required field: category (at least one required)');
  } else {
    const invalid = categories.filter((c) => !CATEGORIES.includes(c));
    if (invalid.length > 0) {
      errors.push(`invalid category values: ${invalid.join(', ')} (allowed: ${CATEGORIES.join(', ')})`);
    }
  }
  if (typeof values['user-intervention-required'] !== 'string') {
    errors.push('missing required field: user-intervention-required (true or false)');
  }
  if (startsWithImperative(values.name)) {
    errors.push(`name "${values.name}" looks imperative; expected a noun phrase`);
  }
  if (startsWithImperative(values.behavior)) {
    errors.push('behavior starts with an imperative; expected a descriptive sentence');
  }
  return errors;
}

function main(argv) {
  const parsed = parseCli(argv);
  const values = parsed.values;

  const errors = validate(values);
  if (errors.length > 0) {
    for (const e of errors) process.stderr.write(`error: ${e}\n`);
    process.exit(1);
  }

  const userInterventionRequired = parseBool(
    values['user-intervention-required'],
    '--user-intervention-required',
  );

  const slug = record.slugForName(values.name);
  const root = paths.home();

  const fields = {
    name: values.name.trim(),
    categories: values.category,
    tags: values.tag || [],
    applies_when: values['applies-when'] || [],
    user_intervention_required: userInterventionRequired,
  };
  const sections = {
    Behavior: values.behavior.trim(),
    Signal: values.signal.trim(),
    Mitigation: values.mitigation.trim(),
  };

  let file;
  try {
    file = record.writeRecord(slug, fields, sections, root, { overwrite: values.force });
  } catch (e) {
    if (e.code === 'EEXIST') {
      process.stderr.write(`error: record already exists for slug "${slug}"; use --force or run the update skill\n`);
      process.exit(1);
    }
    process.stderr.write(`error: unexpected failure writing record: ${e.message}\n`);
    process.exit(2);
  }

  try {
    indexRebuild.rebuildAll(root);
  } catch (e) {
    process.stderr.write(`error: unexpected failure rebuilding indexes: ${e.message}\n`);
    process.exit(2);
  }

  process.stdout.write(`slug: ${slug}\n`);
  process.stdout.write(`file: ${file}\n`);
}

try {
  main(process.argv.slice(2));
} catch (e) {
  process.stderr.write(`error: unexpected failure: ${e.message}\n`);
  process.exit(2);
}
