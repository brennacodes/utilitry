#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const dir = __dirname;
const files = fs
  .readdirSync(dir)
  .filter((f) => f.startsWith('test_') && f.endsWith('.js'))
  .sort();

let totalPass = 0;
let totalFail = 0;
const failedFiles = [];

for (const f of files) {
  process.stdout.write(`\n=== ${f} ===\n`);
  const r = spawnSync('node', [path.join(dir, f)], { stdio: 'inherit' });
  if (r.status === 0) totalPass++;
  else {
    totalFail++;
    failedFiles.push(f);
  }
}

process.stdout.write(`\nfiles: ${totalPass} passed, ${totalFail} failed\n`);
if (failedFiles.length > 0) {
  process.stdout.write(`failed: ${failedFiles.join(', ')}\n`);
  process.exit(1);
}
