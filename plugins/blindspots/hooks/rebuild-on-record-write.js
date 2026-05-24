#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const paths = require('../scripts/lib/paths');
const { rebuildAll } = require('../scripts/lib/index-rebuild');

function readStdinSync() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch (_) {
    return '';
  }
}

function extractPath(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const input = payload.tool_input || payload.toolInput || payload.input || {};
  if (typeof input.file_path === 'string') return input.file_path;
  if (typeof input.path === 'string') return input.path;
  if (typeof input.filePath === 'string') return input.filePath;
  return null;
}

function main() {
  const raw = readStdinSync();
  if (!raw.trim()) return;
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch (_) {
    return;
  }
  const filePath = extractPath(payload);
  if (!filePath || !filePath.endsWith('.md')) return;
  const recordsDir = paths.recordsDir();
  const resolved = path.resolve(filePath);
  const recordsResolved = path.resolve(recordsDir);
  if (!resolved.startsWith(recordsResolved + path.sep)) return;
  try {
    rebuildAll(paths.home());
  } catch (err) {
    process.stderr.write(`blindspots:rebuild-hook error: ${err.message}\n`);
  }
}

try {
  main();
} catch (err) {
  process.stderr.write(`blindspots:rebuild-hook error: ${err.message}\n`);
}
process.exit(0);
