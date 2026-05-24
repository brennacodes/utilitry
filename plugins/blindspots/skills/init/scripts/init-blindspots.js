#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const paths = require('../../../scripts/lib/paths');

const GITIGNORE_BODY = `# blindspots store
*.bak
`;

function ensureDir(p, report) {
  if (fs.existsSync(p)) {
    if (!fs.statSync(p).isDirectory()) {
      throw new Error(`expected directory at ${p} but found a file`);
    }
    report.push(`directory exists: ${p}`);
    return false;
  }
  fs.mkdirSync(p, { recursive: true });
  report.push(`created directory: ${p}`);
  return true;
}

function ensureFile(p, body, report) {
  if (fs.existsSync(p)) {
    report.push(`file exists: ${p}`);
    return false;
  }
  fs.writeFileSync(p, body);
  report.push(`created file: ${p}`);
  return true;
}

function ensureGitRepo(root, report) {
  const gitDir = path.join(root, '.git');
  if (fs.existsSync(gitDir)) {
    report.push(`git repo exists: ${root}`);
    return false;
  }
  const result = spawnSync('git', ['init', '--initial-branch=main', root], { stdio: 'pipe' });
  if (result.status !== 0) {
    const fallback = spawnSync('git', ['init', root], { stdio: 'pipe' });
    if (fallback.status !== 0) {
      throw new Error(`git init failed: ${(fallback.stderr || result.stderr || '').toString().trim()}`);
    }
  }
  report.push(`git init: ${root}`);
  return true;
}

function main() {
  const root = paths.home();
  const report = [];
  ensureDir(root, report);
  ensureDir(paths.recordsDir(root), report);
  ensureFile(paths.gitignorePath(root), GITIGNORE_BODY, report);
  ensureFile(paths.indexPath(root), '{}\n', report);
  ensureFile(paths.tagsPath(root), '{}\n', report);
  ensureGitRepo(root, report);
  process.stdout.write(`blindspots store ready at ${root}\n`);
  for (const line of report) process.stdout.write(`  ${line}\n`);
}

try {
  main();
} catch (err) {
  process.stderr.write(`blindspots:init error: ${err.message}\n`);
  process.exit(1);
}
