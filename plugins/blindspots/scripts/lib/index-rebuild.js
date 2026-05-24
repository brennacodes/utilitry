'use strict';

const fs = require('fs');
const paths = require('./paths');
const { parse } = require('./frontmatter');
const { parseBody } = require('./record');

function firstParagraph(text) {
  const trimmed = (text || '').trim();
  if (!trimmed) return '';
  const para = trimmed.split(/\n\s*\n/, 1)[0];
  return para.replace(/\s+/g, ' ').trim();
}

function readEntries(root) {
  const dir = paths.recordsDir(root);
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter((n) => n.endsWith('.md')).sort();
  const entries = [];
  for (const filename of files) {
    const slug = filename.replace(/\.md$/, '');
    const text = fs.readFileSync(`${dir}/${filename}`, 'utf8');
    let parsed;
    try {
      parsed = parse(text);
    } catch (e) {
      throw new Error(`failed to parse ${filename}: ${e.message}`);
    }
    const sections = parseBody(parsed.body);
    entries.push({
      slug,
      name: parsed.fields.name,
      categories: parsed.fields.categories || [],
      tags: parsed.fields.tags || [],
      applies_when: parsed.fields.applies_when || [],
      user_intervention_required: parsed.fields.user_intervention_required === true,
      behavior: firstParagraph(sections.Behavior || ''),
    });
  }
  return entries;
}

function buildIndex(entries) {
  const out = {};
  for (const e of entries) {
    out[e.slug] = {
      name: e.name,
      categories: e.categories,
      tags: e.tags,
      applies_when: e.applies_when,
      user_intervention_required: e.user_intervention_required === true,
      behavior: e.behavior,
    };
  }
  return out;
}

function buildTags(entries) {
  const counts = {};
  for (const e of entries) {
    for (const tag of e.tags) {
      counts[tag] = (counts[tag] || 0) + 1;
    }
  }
  const sorted = Object.keys(counts).sort();
  const out = {};
  for (const k of sorted) out[k] = counts[k];
  return out;
}

function rebuildIndex(root) {
  const entries = readEntries(root);
  const data = buildIndex(entries);
  const target = paths.indexPath(root);
  fs.writeFileSync(target, JSON.stringify(data, null, 2) + '\n');
  return { path: target, count: entries.length };
}

function rebuildTags(root) {
  const entries = readEntries(root);
  const data = buildTags(entries);
  const target = paths.tagsPath(root);
  fs.writeFileSync(target, JSON.stringify(data, null, 2) + '\n');
  return { path: target, tagCount: Object.keys(data).length };
}

function rebuildAll(root) {
  const entries = readEntries(root);
  const indexFile = paths.indexPath(root);
  const tagsFile = paths.tagsPath(root);
  fs.writeFileSync(indexFile, JSON.stringify(buildIndex(entries), null, 2) + '\n');
  fs.writeFileSync(tagsFile, JSON.stringify(buildTags(entries), null, 2) + '\n');
  return { count: entries.length };
}

function isIndexStale(root) {
  const recordsDir = paths.recordsDir(root);
  const indexFile = paths.indexPath(root);
  if (!fs.existsSync(recordsDir)) return false;
  if (!fs.existsSync(indexFile)) return true;
  const recordsMtime = fs.statSync(recordsDir).mtimeMs;
  const indexMtime = fs.statSync(indexFile).mtimeMs;
  if (recordsMtime > indexMtime) return true;
  for (const name of fs.readdirSync(recordsDir)) {
    if (!name.endsWith('.md')) continue;
    const m = fs.statSync(`${recordsDir}/${name}`).mtimeMs;
    if (m > indexMtime) return true;
  }
  return false;
}

function ensureFreshIndex(root) {
  if (!isIndexStale(root)) return false;
  rebuildAll(root);
  return true;
}

module.exports = {
  readEntries,
  buildIndex,
  buildTags,
  rebuildIndex,
  rebuildTags,
  rebuildAll,
  isIndexStale,
  ensureFreshIndex,
};
