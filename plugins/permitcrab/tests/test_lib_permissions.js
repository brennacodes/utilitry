#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const libDir = path.join(__dirname, '..', 'scripts', 'lib');
const perms = require(path.join(libDir, 'permissions'));

let pass = 0;
let fail = 0;
const failures = [];

function t(name, fn) {
  try {
    fn();
    pass += 1;
    process.stdout.write('  PASS  ' + name + '\n');
  } catch (err) {
    fail += 1;
    failures.push({ name, err });
    process.stdout.write('  FAIL  ' + name + ': ' + (err && err.message ? err.message : String(err)) + '\n');
  }
}

function eq(a, b, msg) {
  if (a !== b) throw new Error((msg || 'mismatch') + ': expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a));
}

process.stdout.write('test_lib_permissions.js\n');

t('globToRegex translates ** to .*', () => {
  const r = perms.globToRegex('**/foo.md');
  eq(r, '.*(.*/)?foo\\.md');
});

t('globToRegex translates single * to non-slash', () => {
  eq(perms.globToRegex('*.md'), '[^/]*\\.md');
});

t('globToRegex escapes regex metacharacters', () => {
  eq(perms.globToRegex('a+b(c)'), 'a\\+b\\(c\\)');
});

t('canonicalPath resolves a non-existent path through existing parent', () => {
  const tmpdir = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-canon-'));
  const realTmp = fs.realpathSync.native(tmpdir);
  const target = path.join(tmpdir, 'does-not-exist.txt');
  const c = perms.canonicalPath(target);
  // Matches realpath -m: existing parent is realpath'd, missing leaf appended.
  eq(c, path.join(realTmp, 'does-not-exist.txt'));
  fs.rmSync(tmpdir, { recursive: true, force: true });
});

t('canonicalPath follows symlinks in existing components', () => {
  const tmpdir = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-canon-'));
  const real = fs.realpathSync.native(tmpdir);
  const realInner = path.join(real, 'real-inner');
  fs.mkdirSync(realInner);
  const linkInner = path.join(real, 'link-inner');
  fs.symlinkSync(realInner, linkInner);
  const target = path.join(linkInner, 'inside.txt');
  fs.writeFileSync(target, 'x');
  const c = perms.canonicalPath(target);
  eq(c, fs.realpathSync.native(target));
  fs.rmSync(tmpdir, { recursive: true, force: true });
});

t('canonicalPath follows non-leaf symlink when leaf does not exist (realpath -m)', () => {
  const tmpdir = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-canon-'));
  const real = fs.realpathSync.native(tmpdir);
  const realInner = path.join(real, 'real-inner');
  fs.mkdirSync(realInner);
  const linkInner = path.join(real, 'link-inner');
  fs.symlinkSync(realInner, linkInner);
  const missingLeaf = path.join(linkInner, 'missing.txt');
  const c = perms.canonicalPath(missingLeaf);
  // Parent symlink should be followed; missing leaf appended lexically.
  eq(c, path.join(realInner, 'missing.txt'));
  fs.rmSync(tmpdir, { recursive: true, force: true });
});

t('safetyChecks denies bash shell operators', () => {
  const r = perms.safetyChecks('bash', { command: 'echo a; echo b' });
  if (!r || r.decision !== 'deny') throw new Error('expected deny, got ' + JSON.stringify(r));
});

t('safetyChecks denies find -exec', () => {
  const r = perms.safetyChecks('bash', { command: 'find . -name foo -exec rm {} \\;' });
  if (!r || r.decision !== 'deny') throw new Error('expected deny, got ' + JSON.stringify(r));
});

t('safetyChecks allows plain command', () => {
  const r = perms.safetyChecks('bash', { command: 'git status' });
  if (r !== null) throw new Error('expected null, got ' + JSON.stringify(r));
});

t('safetyChecks denies path with shell operators', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-canon-'));
  const r = perms.safetyChecks('read', { file_path: path.join(tmp, 'bad;rm.md') });
  fs.rmSync(tmp, { recursive: true, force: true });
  if (!r || r.decision !== 'deny') throw new Error('expected deny, got ' + JSON.stringify(r));
});

t('evaluate returns approve for matching bash pattern', () => {
  const result = perms.evaluate(
    { allow: { bash: ['^git status$'], paths: [] }, deny: { bash: [], paths: [] } },
    { toolType: 'bash', input: { command: 'git status' } },
  );
  eq(result, 'approve');
});

t('evaluate returns nomatch when no allow and no deny match', () => {
  const result = perms.evaluate(
    { allow: { bash: ['^git status$'], paths: [] }, deny: { bash: [], paths: [] } },
    { toolType: 'bash', input: { command: 'git push' } },
  );
  eq(result, 'nomatch');
});

t('evaluate returns deny when only deny matches', () => {
  const result = perms.evaluate(
    { allow: { bash: [], paths: [] }, deny: { bash: ['^rm '], paths: [] } },
    { toolType: 'bash', input: { command: 'rm file' } },
  );
  eq(result, 'deny');
});

t('evaluate returns conflict when both allow and deny match', () => {
  const result = perms.evaluate(
    { allow: { bash: ['^git'], paths: [] }, deny: { bash: ['push'], paths: [] } },
    { toolType: 'bash', input: { command: 'git push' } },
  );
  eq(result, 'conflict');
});

t('evaluate skips bash patterns with no literal characters', () => {
  const result = perms.evaluate(
    { allow: { bash: ['.*'], paths: [] }, deny: { bash: [], paths: [] } },
    { toolType: 'bash', input: { command: 'git status' } },
  );
  eq(result, 'nomatch');
});

t('evaluate handles read access with both', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-canon-'));
  const file = path.join(tmp, 'notes.md');
  fs.writeFileSync(file, 'x');
  const result = perms.evaluate(
    { allow: { bash: [], paths: [{ pattern: '*.md', access: 'both' }] }, deny: { bash: [], paths: [] } },
    { toolType: 'read', input: { file_path: file } },
  );
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, 'approve');
});

t('evaluate does not approve read when access is write-only', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-canon-'));
  const file = path.join(tmp, 'notes.md');
  fs.writeFileSync(file, 'x');
  const result = perms.evaluate(
    { allow: { bash: [], paths: [{ pattern: '*.md', access: 'write' }] }, deny: { bash: [], paths: [] } },
    { toolType: 'read', input: { file_path: file } },
  );
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, 'nomatch');
});

t('loadFromSkillMd reads a permissions block', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-canon-'));
  const skill = path.join(tmp, 'SKILL.md');
  fs.writeFileSync(skill, '---\nname: x\npermissions:\n  bash:\n    - "^git status$"\n  paths:\n    - pattern: "*.md"\n      access: read\n---\nbody\n');
  const loaded = perms.loadFromSkillMd(skill);
  fs.rmSync(tmp, { recursive: true, force: true });
  if (!loaded) throw new Error('expected loaded perms');
  eq(loaded.allow.bash[0], '^git status$');
  eq(loaded.allow.paths[0].pattern, '*.md');
  eq(loaded.allow.paths[0].access, 'read');
});

t('loadFromSkillMd returns null on missing permissions block', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-canon-'));
  const skill = path.join(tmp, 'SKILL.md');
  fs.writeFileSync(skill, '---\nname: x\n---\nbody\n');
  const loaded = perms.loadFromSkillMd(skill);
  fs.rmSync(tmp, { recursive: true, force: true });
  if (loaded !== null) throw new Error('expected null, got ' + JSON.stringify(loaded));
});

process.stdout.write('\n');
process.stdout.write('  ' + pass + ' passed, ' + fail + ' failed\n');
process.exit(fail === 0 ? 0 : 1);
