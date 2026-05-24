'use strict';

const fs = require('fs');
const path = require('path');
const { parse, stringify } = require('./frontmatter');
const { invalidCategories } = require('./categories');
const { slugify } = require('./slug');
const paths = require('./paths');

const REQUIRED_FIELDS = ['name', 'categories', 'tags', 'applies_when', 'user_intervention_required'];
const SECTION_ORDER = ['Behavior', 'Signal', 'Mitigation'];
const SECTION_HEADER_RE = /^##\s+(Behavior|Signal|Mitigation)\s*$/;

function validateFields(fields) {
  const errors = [];
  for (const key of REQUIRED_FIELDS) {
    if (!(key in fields)) {
      errors.push(`missing required field: ${key}`);
    }
  }
  if (typeof fields.name === 'string') {
    if (!fields.name.trim()) errors.push('name is empty');
  } else if (fields.name !== undefined) {
    errors.push('name must be a string');
  }
  for (const listKey of ['categories', 'tags', 'applies_when']) {
    const v = fields[listKey];
    if (v !== undefined && !Array.isArray(v)) {
      errors.push(`${listKey} must be a list`);
    }
  }
  if (Array.isArray(fields.categories)) {
    const bad = invalidCategories(fields.categories);
    if (bad.length > 0) {
      errors.push(`invalid categories: ${bad.join(', ')}`);
    }
  }
  if ('user_intervention_required' in fields && typeof fields.user_intervention_required !== 'boolean') {
    errors.push('user_intervention_required must be a boolean');
  }
  return errors;
}

function parseBody(body) {
  const lines = body.split('\n');
  const sections = {};
  let current = null;
  let buf = [];
  function flush() {
    if (current) {
      sections[current] = buf.join('\n').replace(/^\n+|\n+$/g, '');
    }
  }
  for (const line of lines) {
    const m = line.match(SECTION_HEADER_RE);
    if (m) {
      flush();
      current = m[1];
      buf = [];
      continue;
    }
    if (current) buf.push(line);
  }
  flush();
  return sections;
}

function validateBody(body) {
  const sections = parseBody(body);
  const errors = [];
  for (const name of SECTION_ORDER) {
    if (!(name in sections) || !sections[name].trim()) {
      errors.push(`missing or empty section: ${name}`);
    }
  }
  const headers = [];
  const re = /^##\s+(\S.*?)\s*$/gm;
  let m;
  while ((m = re.exec(body)) !== null) headers.push(m[1]);
  const seen = SECTION_ORDER.filter((s) => headers.includes(s));
  if (seen.length === SECTION_ORDER.length) {
    for (let i = 0; i < SECTION_ORDER.length; i++) {
      if (seen[i] !== SECTION_ORDER[i]) {
        errors.push(`sections out of order; expected ${SECTION_ORDER.join(', ')}`);
        break;
      }
    }
  }
  return { sections, errors };
}

function formatRecord(fields, sections) {
  const fm = {
    name: fields.name,
    categories: fields.categories || [],
    tags: fields.tags || [],
    applies_when: fields.applies_when || [],
    user_intervention_required: fields.user_intervention_required === true,
  };
  const body = [];
  body.push(`# ${fields.name}`);
  body.push('');
  for (const section of SECTION_ORDER) {
    body.push(`## ${section}`);
    body.push('');
    body.push((sections[section] || '').replace(/\s+$/g, ''));
    body.push('');
  }
  while (body.length > 0 && body[body.length - 1] === '') body.pop();
  return stringify(fm, body.join('\n') + '\n');
}

function readRecord(slug, root) {
  const file = paths.recordPath(slug, root);
  if (!fs.existsSync(file)) {
    const err = new Error(`record not found: ${slug}`);
    err.code = 'ENOENT';
    throw err;
  }
  const text = fs.readFileSync(file, 'utf8');
  const { fields, body } = parse(text);
  return { slug, file, fields, body };
}

function writeRecord(slug, fields, sections, root, opts) {
  const file = paths.recordPath(slug, root);
  if (!opts || !opts.overwrite) {
    if (fs.existsSync(file)) {
      const err = new Error(`record already exists: ${slug}`);
      err.code = 'EEXIST';
      throw err;
    }
  }
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, formatRecord(fields, sections));
  return file;
}

function listRecords(root) {
  const dir = paths.recordsDir(root);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((n) => n.endsWith('.md'))
    .map((n) => n.replace(/\.md$/, ''))
    .sort();
}

function slugForName(name) {
  return slugify(name);
}

module.exports = {
  REQUIRED_FIELDS,
  SECTION_ORDER,
  validateFields,
  validateBody,
  parseBody,
  formatRecord,
  readRecord,
  writeRecord,
  listRecords,
  slugForName,
};
