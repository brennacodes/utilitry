#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

function libDir() {
  return path.join(__dirname, '..', '..', '..', 'scripts', 'lib');
}

const yaml = require(path.join(libDir(), 'js-yaml'));
const { logSecurity } = require(path.join(libDir(), 'io'));

function main() {
  const args = process.argv.slice(2);
  if (args.length < 2) {
    process.stderr.write('usage: setup-test-prepare.js <perms.yaml> <test-plan.json>\n');
    process.exit(2);
  }

  const permsFile = args[0];
  const planFile = args[1];

  if (!fs.existsSync(permsFile)) {
    process.stderr.write('setup-test-prepare: permissions file not found: ' + permsFile + '\n');
    process.exit(2);
  }
  if (!fs.existsSync(planFile)) {
    process.stderr.write('setup-test-prepare: test plan file not found: ' + planFile + '\n');
    process.exit(2);
  }

  const scriptDir = __dirname;
  const pluginRoot = path.resolve(scriptDir, '..', '..', '..');
  const setupTestDir = path.join(pluginRoot, 'skills', 'setup-test');
  const skillMd = path.join(setupTestDir, 'SKILL.md');

  if (!fs.existsSync(skillMd)) {
    process.stderr.write('setup-test-prepare: setup-test SKILL.md not found: ' + skillMd + '\n');
    process.exit(2);
  }

  const content = fs.readFileSync(skillMd, 'utf8');
  const parts = splitFrontmatter(content);
  if (!parts) {
    process.stderr.write('setup-test-prepare: malformed frontmatter in ' + skillMd + '\n');
    process.exit(1);
  }
  let frontmatter = parts.frontmatter;
  const body = parts.body;

  const permsText = fs.readFileSync(permsFile, 'utf8');
  let permsObj;
  try {
    permsObj = yaml.load(permsText);
  } catch (err) {
    process.stderr.write('setup-test-prepare: candidate permissions YAML is malformed\n');
    process.stderr.write((err && err.message ? err.message : String(err)) + '\n');
    process.exit(1);
  }

  if (!permsObj || typeof permsObj !== 'object' || !Object.prototype.hasOwnProperty.call(permsObj, 'permissions')) {
    process.stderr.write("setup-test-prepare: candidate file must define a top-level 'permissions:' mapping\n");
    process.exit(1);
  }

  const permsBlock = permsText.replace(/\n+$/, '') + '\n';

  let newFm = frontmatter;
  const re = /\npermissions:[\s\S]*?(?=\n[A-Za-z_-]+:|$)/;
  if (re.test(newFm)) {
    newFm = newFm.replace(re, '\n' + permsBlock);
  } else {
    newFm = newFm.replace(/\n+$/, '') + '\n' + permsBlock;
  }

  const stray = newFm.match(/\npermissions:/g) || [];
  if (stray.length > 1) {
    const idx = newFm.indexOf('\npermissions:');
    newFm = newFm.slice(0, idx) + '\n' + permsBlock;
  }

  fs.writeFileSync(skillMd, '---' + newFm + '---' + body);

  fs.copyFileSync(planFile, path.join(setupTestDir, 'test-plan.json'));
  try { fs.unlinkSync(path.join(setupTestDir, 'last-report.json')); } catch (_err) {}

  const validator = path.join(scriptDir, 'validate-frontmatter.js');
  const r = spawnSync(process.execPath, [validator, skillMd], { stdio: 'ignore' });
  if (r.status !== 0) {
    process.stderr.write('setup-test-prepare: validation failed after injection\n');
    process.exit(1);
  }

  const lineCount = fs.readFileSync(permsFile, 'utf8').split('\n').filter((l, i, arr) => i < arr.length - 1 || l.length > 0).length;
  process.stdout.write('setup-test-prepare: injected ' + lineCount + ' lines of permissions; test plan ready at ' + path.join(setupTestDir, 'test-plan.json') + '\n');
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
  try { logSecurity('ERROR ' + (process.argv[1] || 'setup-test-prepare.js') + ': ' + (err && (err.stack || err.message) || String(err))); } catch (_e) {}
  process.exit(0);
}
