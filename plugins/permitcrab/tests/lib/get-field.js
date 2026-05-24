#!/usr/bin/env node
'use strict';

// Usage: get-field.js <dotted.path> <json-file-or-->
// If second arg is '-', read JSON from stdin.

const dotted = process.argv[2] || '';
const src = process.argv[3] || '-';

function emit(value) {
  if (value === undefined || value === null) { process.stdout.write(''); return; }
  if (typeof value === 'string') { process.stdout.write(value); return; }
  process.stdout.write(JSON.stringify(value));
}

function lookup(obj, dotted) {
  const parts = dotted.split('.');
  let cur = obj;
  for (const p of parts) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[p];
  }
  return cur;
}

function fromText(text) {
  let obj;
  try { obj = JSON.parse(text); } catch (_err) { process.exit(2); }
  emit(lookup(obj, dotted));
}

if (src === '-') {
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => { buf += chunk; });
  process.stdin.on('end', () => fromText(buf));
} else {
  const fs = require('fs');
  fromText(fs.readFileSync(src, 'utf8'));
}
