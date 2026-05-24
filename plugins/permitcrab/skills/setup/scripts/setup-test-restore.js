#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

function libDir() {
  return path.join(__dirname, '..', '..', '..', 'scripts', 'lib');
}

const { logSecurity } = require(path.join(libDir(), 'io'));

function main() {
  const scriptDir = __dirname;
  const pluginRoot = path.resolve(scriptDir, '..', '..', '..');
  const setupTestDir = path.join(pluginRoot, 'skills', 'setup-test');
  const skillMd = path.join(setupTestDir, 'SKILL.md');

  if (!fs.existsSync(skillMd)) {
    process.stderr.write('setup-test-restore: setup-test SKILL.md not found: ' + skillMd + '\n');
    process.exit(2);
  }

  const content = fs.readFileSync(skillMd, 'utf8');
  const parts = splitFrontmatter(content);
  if (!parts) {
    process.stderr.write('setup-test-restore: malformed frontmatter in ' + skillMd + '\n');
    process.exit(1);
  }
  let frontmatter = parts.frontmatter;
  const body = parts.body;

  const baseline = 'permissions:\n  paths: []\n  bash: []\n';

  const re = /\npermissions:[\s\S]*?(?=\n[A-Za-z_-]+:|$)/;
  let newFm;
  if (re.test(frontmatter)) {
    newFm = frontmatter.replace(re, '\n' + baseline);
  } else {
    newFm = frontmatter.replace(/\n+$/, '') + '\n' + baseline;
  }

  const stray = newFm.match(/\npermissions:/g) || [];
  if (stray.length > 1) {
    const idx = newFm.indexOf('\npermissions:');
    newFm = newFm.slice(0, idx) + '\n' + baseline;
  }

  fs.writeFileSync(skillMd, '---' + newFm + '---' + body);

  try { fs.unlinkSync(path.join(setupTestDir, 'test-plan.json')); } catch (_err) {}
  try { fs.unlinkSync(path.join(setupTestDir, 'last-report.json')); } catch (_err) {}

  const validator = path.join(scriptDir, 'validate-frontmatter.js');
  const r = spawnSync(process.execPath, [validator, skillMd], { stdio: 'ignore' });
  if (r.status !== 0) {
    process.stderr.write('setup-test-restore: validation failed after restore\n');
    process.exit(1);
  }

  process.stdout.write('setup-test-restore: baseline restored\n');
}

function splitFrontmatter(content) {
  if (!content.startsWith('---\n') && !content.startsWith('---\r\n')) return null;
  const afterOpen = content.slice(content.indexOf('\n') + 1);
  const closeIdx = afterOpen.indexOf('\n---');
  if (closeIdx === -1) return null;
  const frontmatter = '\n' + afterOpen.slice(0, closeIdx) + '\n';
  const body = afterOpen.slice(closeIdx + 4);
  return { frontmatter, body };
}

try {
  main();
} catch (err) {
  try { logSecurity('ERROR ' + (process.argv[1] || 'setup-test-restore.js') + ': ' + (err && (err.stack || err.message) || String(err))); } catch (_e) {}
  process.exit(0);
}
