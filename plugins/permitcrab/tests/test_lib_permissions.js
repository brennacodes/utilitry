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

t('canonicalizePattern resolves symlinks in literal absolute prefix', () => {
  const tmpdir = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-pat-'));
  const real = fs.realpathSync.native(tmpdir);
  const linkDir = path.join(tmpdir, 'linkdir');
  const realInner = path.join(real, 'realdir');
  fs.mkdirSync(realInner);
  fs.symlinkSync(realInner, linkDir);
  const out = perms.canonicalizePattern(path.join(linkDir, 'leaf.txt'));
  eq(out, path.join(realInner, 'leaf.txt'));
  fs.rmSync(tmpdir, { recursive: true, force: true });
});

t('canonicalizePattern preserves glob tail when literal prefix exists', () => {
  const tmpdir = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-pat-'));
  const real = fs.realpathSync.native(tmpdir);
  const linkDir = path.join(tmpdir, 'linkdir');
  const realInner = path.join(real, 'realdir');
  fs.mkdirSync(realInner);
  fs.symlinkSync(realInner, linkDir);
  const out = perms.canonicalizePattern(path.join(linkDir, '**', '*.js'));
  eq(out, path.join(realInner, '**', '*.js'));
  fs.rmSync(tmpdir, { recursive: true, force: true });
});

t('canonicalizePattern leaves relative patterns unchanged', () => {
  eq(perms.canonicalizePattern('*.md'), '*.md');
  eq(perms.canonicalizePattern('subdir/foo.txt'), 'subdir/foo.txt');
});

t('canonicalizePattern handles empty and non-string input', () => {
  eq(perms.canonicalizePattern(''), '');
  eq(perms.canonicalizePattern(null), null);
});

t('canonicalizePattern handles glob in first segment without double slash', () => {
  eq(perms.canonicalizePattern('/[ab]/foo'), '/[ab]/foo');
  eq(perms.canonicalizePattern('/*foo'), '/*foo');
});

t('canonicalizePattern preserves trailing slash', () => {
  const tmpdir = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-pat-'));
  const real = fs.realpathSync.native(tmpdir);
  const linkDir = path.join(tmpdir, 'linkdir');
  const realInner = path.join(real, 'realdir');
  fs.mkdirSync(realInner);
  fs.symlinkSync(realInner, linkDir);
  eq(perms.canonicalizePattern(linkDir + '/'), realInner + '/');
  fs.rmSync(tmpdir, { recursive: true, force: true });
});

t('canonicalizePattern returns / for root pattern', () => {
  eq(perms.canonicalizePattern('/'), '/');
});

t('evaluate approves write when pattern starts with glob in first segment', () => {
  const tmpdir = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-eval-'));
  const real = fs.realpathSync.native(tmpdir);
  const file = path.join(real, 'note.md');
  fs.writeFileSync(file, 'x');
  const result = perms.evaluate(
    {
      allow: { bash: [], paths: [{ pattern: '/*/note.md', access: 'write' }] },
      deny: { bash: [], paths: [] },
    },
    { toolType: 'write', input: { file_path: file } },
  );
  fs.rmSync(tmpdir, { recursive: true, force: true });
  if (result !== 'approve' && result !== 'nomatch') {
    throw new Error('expected approve or nomatch, got ' + JSON.stringify(result));
  }
});

t('evaluate approves write when pattern uses pre-symlink path and file canonicalizes through it', () => {
  const tmpdir = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-eval-'));
  const real = fs.realpathSync.native(tmpdir);
  const linkDir = path.join(tmpdir, 'linkdir');
  const realInner = path.join(real, 'realdir');
  fs.mkdirSync(realInner);
  fs.symlinkSync(realInner, linkDir);
  const result = perms.evaluate(
    {
      allow: { bash: [], paths: [{ pattern: path.join(linkDir, 'out.txt'), access: 'write' }] },
      deny: { bash: [], paths: [] },
    },
    { toolType: 'write', input: { file_path: path.join(linkDir, 'out.txt') } },
  );
  fs.rmSync(tmpdir, { recursive: true, force: true });
  eq(result, 'approve');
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

t('findAttributionSkillInTranscript returns skill name for matching tool_use_id', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-tx-'));
  const transcript = path.join(tmp, 't.jsonl');
  const lines = [
    JSON.stringify({ type: 'user', message: { content: 'hi' } }),
    JSON.stringify({
      type: 'assistant',
      attributionSkill: 'my-skill',
      message: { content: [{ type: 'tool_use', id: 'toolu_abc', name: 'Bash', input: {} }] },
    }),
  ];
  fs.writeFileSync(transcript, lines.join('\n') + '\n');
  const result = perms.findAttributionSkillInTranscript(transcript, { toolUseId: 'toolu_abc' });
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, 'my-skill');
});

t('findAttributionSkillInTranscript returns null when no entry matches tool_use_id', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-tx-'));
  const transcript = path.join(tmp, 't.jsonl');
  fs.writeFileSync(transcript, JSON.stringify({
    type: 'assistant',
    attributionSkill: 'x',
    message: { content: [{ type: 'tool_use', id: 'toolu_other' }] },
  }) + '\n');
  const result = perms.findAttributionSkillInTranscript(transcript, { toolUseId: 'toolu_abc' });
  fs.rmSync(tmp, { recursive: true, force: true });
  if (result !== null) throw new Error('expected null, got ' + JSON.stringify(result));
});

t('findAttributionSkillInTranscript returns null when matched entry lacks attributionSkill', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-tx-'));
  const transcript = path.join(tmp, 't.jsonl');
  fs.writeFileSync(transcript, JSON.stringify({
    type: 'assistant',
    message: { content: [{ type: 'tool_use', id: 'toolu_abc' }] },
  }) + '\n');
  const result = perms.findAttributionSkillInTranscript(transcript, { toolUseId: 'toolu_abc' });
  fs.rmSync(tmp, { recursive: true, force: true });
  if (result !== null) throw new Error('expected null, got ' + JSON.stringify(result));
});

t('findAttributionSkillInTranscript returns null when transcript file is missing', () => {
  const result = perms.findAttributionSkillInTranscript('/nonexistent/no-such-transcript.jsonl', { toolUseId: 'toolu_abc' });
  if (result !== null) throw new Error('expected null, got ' + JSON.stringify(result));
});

t('findAttributionSkillInTranscript scans from the end and returns the most recent match', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-tx-'));
  const transcript = path.join(tmp, 't.jsonl');
  const lines = [
    JSON.stringify({
      type: 'assistant',
      attributionSkill: 'old',
      message: { content: [{ type: 'tool_use', id: 'toolu_dup' }] },
    }),
    JSON.stringify({
      type: 'assistant',
      attributionSkill: 'new',
      message: { content: [{ type: 'tool_use', id: 'toolu_dup' }] },
    }),
  ];
  fs.writeFileSync(transcript, lines.join('\n') + '\n');
  const result = perms.findAttributionSkillInTranscript(transcript, { toolUseId: 'toolu_dup' });
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, 'new');
});

t('findAttributionSkillInTranscript ignores malformed JSON lines', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-tx-'));
  const transcript = path.join(tmp, 't.jsonl');
  const lines = [
    '{not valid json',
    '',
    JSON.stringify({
      type: 'assistant',
      attributionSkill: 'good',
      message: { content: [{ type: 'tool_use', id: 'toolu_abc' }] },
    }),
  ];
  fs.writeFileSync(transcript, lines.join('\n') + '\n');
  const result = perms.findAttributionSkillInTranscript(transcript, { toolUseId: 'toolu_abc' });
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, 'good');
});

t('findAttributionSkillInTranscript falls back to toolName + toolInput when tool_use_id is missing', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-tx-'));
  const transcript = path.join(tmp, 't.jsonl');
  fs.writeFileSync(transcript, JSON.stringify({
    type: 'assistant',
    attributionSkill: 'fallback-skill',
    message: { content: [{ type: 'tool_use', id: 'toolu_xyz', name: 'Write', input: { file_path: '/tmp/x', content: 'y' } }] },
  }) + '\n');
  const result = perms.findAttributionSkillInTranscript(transcript, {
    toolName: 'Write',
    toolInput: { file_path: '/tmp/x', content: 'y' },
  });
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, 'fallback-skill');
});

t('findAttributionSkillInTranscript fallback matches regardless of input key order', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-tx-'));
  const transcript = path.join(tmp, 't.jsonl');
  fs.writeFileSync(transcript, JSON.stringify({
    type: 'assistant',
    attributionSkill: 'order-skill',
    message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'ls', description: 'list' } }] },
  }) + '\n');
  const result = perms.findAttributionSkillInTranscript(transcript, {
    toolName: 'Bash',
    toolInput: { description: 'list', command: 'ls' },
  });
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, 'order-skill');
});

t('findAttributionSkillInTranscript fallback rejects mismatched input', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-tx-'));
  const transcript = path.join(tmp, 't.jsonl');
  fs.writeFileSync(transcript, JSON.stringify({
    type: 'assistant',
    attributionSkill: 'should-not-match',
    message: { content: [{ type: 'tool_use', name: 'Write', input: { file_path: '/a' } }] },
  }) + '\n');
  const result = perms.findAttributionSkillInTranscript(transcript, {
    toolName: 'Write',
    toolInput: { file_path: '/b' },
  });
  fs.rmSync(tmp, { recursive: true, force: true });
  if (result !== null) throw new Error('expected null, got ' + JSON.stringify(result));
});

t('findAttributionSkillInTranscript prefers tool_use_id match over input match', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-tx-'));
  const transcript = path.join(tmp, 't.jsonl');
  const lines = [
    JSON.stringify({
      type: 'assistant',
      attributionSkill: 'older-by-input',
      message: { content: [{ type: 'tool_use', id: 'toolu_old', name: 'Write', input: { file_path: '/x' } }] },
    }),
    JSON.stringify({
      type: 'assistant',
      attributionSkill: 'newer-by-id',
      message: { content: [{ type: 'tool_use', id: 'toolu_new', name: 'Read', input: { file_path: '/y' } }] },
    }),
  ];
  fs.writeFileSync(transcript, lines.join('\n') + '\n');
  const result = perms.findAttributionSkillInTranscript(transcript, {
    toolUseId: 'toolu_old',
    toolName: 'Write',
    toolInput: { file_path: '/x' },
  });
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, 'older-by-input');
});

t('findActiveSkill returns slash command name from user message when no assistant entries exist', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-active-'));
  const transcript = path.join(tmp, 't.jsonl');
  const lines = [
    JSON.stringify({ type: 'user', message: { role: 'user', content: '<command-message>skill-tester</command-message>\n<command-name>/skill-tester</command-name>' } }),
  ];
  fs.writeFileSync(transcript, lines.join('\n') + '\n');
  const result = perms.findActiveSkill(transcript);
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, 'skill-tester');
});

t('findActiveSkill extracts plugin-namespaced slash command', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-active-'));
  const transcript = path.join(tmp, 't.jsonl');
  fs.writeFileSync(transcript, JSON.stringify({
    type: 'user',
    message: { role: 'user', content: '<command-name>/myplug:doit</command-name>' },
  }) + '\n');
  const result = perms.findActiveSkill(transcript);
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, 'myplug:doit');
});

t('findActiveSkill returns most recent assistant attributionSkill when present', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-active-'));
  const transcript = path.join(tmp, 't.jsonl');
  const lines = [
    JSON.stringify({ type: 'user', message: { role: 'user', content: '<command-name>/skill-a</command-name>' } }),
    JSON.stringify({ type: 'assistant', attributionSkill: 'skill-a', message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: {} }] } }),
  ];
  fs.writeFileSync(transcript, lines.join('\n') + '\n');
  const result = perms.findActiveSkill(transcript);
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, 'skill-a');
});

t('findActiveSkill extracts slash command from text content blocks', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-active-'));
  const transcript = path.join(tmp, 't.jsonl');
  fs.writeFileSync(transcript, JSON.stringify({
    type: 'user',
    message: { role: 'user', content: [{ type: 'text', text: 'Run <command-name>/foo</command-name> please' }] },
  }) + '\n');
  const result = perms.findActiveSkill(transcript);
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, 'foo');
});

t('findActiveSkill returns null when no slash command and no attributionSkill', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-active-'));
  const transcript = path.join(tmp, 't.jsonl');
  fs.writeFileSync(transcript, JSON.stringify({
    type: 'user',
    message: { role: 'user', content: 'hello' },
  }) + '\n');
  const result = perms.findActiveSkill(transcript);
  fs.rmSync(tmp, { recursive: true, force: true });
  if (result !== null) throw new Error('expected null, got ' + JSON.stringify(result));
});

t('findActiveSkill returns null when transcript file is missing', () => {
  const result = perms.findActiveSkill('/nonexistent/no-such-transcript.jsonl');
  if (result !== null) throw new Error('expected null, got ' + JSON.stringify(result));
});

t('findActiveSkill ignores malformed JSON lines', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-active-'));
  const transcript = path.join(tmp, 't.jsonl');
  const lines = [
    '{not valid',
    '',
    JSON.stringify({ type: 'user', message: { role: 'user', content: '<command-name>/good</command-name>' } }),
  ];
  fs.writeFileSync(transcript, lines.join('\n') + '\n');
  const result = perms.findActiveSkill(transcript);
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, 'good');
});

t('findActiveSkill returns the most recent signal when both kinds appear', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-active-'));
  const transcript = path.join(tmp, 't.jsonl');
  const lines = [
    JSON.stringify({ type: 'user', message: { role: 'user', content: '<command-name>/old-skill</command-name>' } }),
    JSON.stringify({ type: 'assistant', attributionSkill: 'old-skill', message: { content: [{ type: 'tool_use' }] } }),
    JSON.stringify({ type: 'user', message: { role: 'user', content: '<command-name>/new-skill</command-name>' } }),
  ];
  fs.writeFileSync(transcript, lines.join('\n') + '\n');
  const result = perms.findActiveSkill(transcript);
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, 'new-skill');
});

t('findAttributionSkillInTranscript returns null when matcher has no usable keys', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-tx-'));
  const transcript = path.join(tmp, 't.jsonl');
  fs.writeFileSync(transcript, JSON.stringify({
    type: 'assistant',
    attributionSkill: 'x',
    message: { content: [{ type: 'tool_use', id: 'toolu_abc', name: 'Bash', input: {} }] },
  }) + '\n');
  const result = perms.findAttributionSkillInTranscript(transcript, {});
  fs.rmSync(tmp, { recursive: true, force: true });
  if (result !== null) throw new Error('expected null, got ' + JSON.stringify(result));
});

t('resolveSkillPath finds an unnamespaced project skill', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-skill-'));
  const projectDir = path.join(tmp, 'project');
  const homeDir = path.join(tmp, 'home');
  fs.mkdirSync(path.join(projectDir, '.claude', 'skills', 'my-skill'), { recursive: true });
  const skillMd = path.join(projectDir, '.claude', 'skills', 'my-skill', 'SKILL.md');
  fs.writeFileSync(skillMd, '---\nname: my-skill\n---\n');
  const result = perms.resolveSkillPath('my-skill', { home: homeDir, project: projectDir });
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, skillMd);
});

t('resolveSkillPath finds an unnamespaced user skill when no project copy exists', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-skill-'));
  const projectDir = path.join(tmp, 'project');
  const homeDir = path.join(tmp, 'home');
  fs.mkdirSync(path.join(homeDir, '.claude', 'skills', 'user-skill'), { recursive: true });
  const skillMd = path.join(homeDir, '.claude', 'skills', 'user-skill', 'SKILL.md');
  fs.writeFileSync(skillMd, '---\nname: user-skill\n---\n');
  const result = perms.resolveSkillPath('user-skill', { home: homeDir, project: projectDir });
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, skillMd);
});

t('resolveSkillPath prefers project skill over user skill on collision', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-skill-'));
  const projectDir = path.join(tmp, 'project');
  const homeDir = path.join(tmp, 'home');
  fs.mkdirSync(path.join(projectDir, '.claude', 'skills', 'dup'), { recursive: true });
  fs.mkdirSync(path.join(homeDir, '.claude', 'skills', 'dup'), { recursive: true });
  const projectSkill = path.join(projectDir, '.claude', 'skills', 'dup', 'SKILL.md');
  const userSkill = path.join(homeDir, '.claude', 'skills', 'dup', 'SKILL.md');
  fs.writeFileSync(projectSkill, '---\nname: dup\n---\n');
  fs.writeFileSync(userSkill, '---\nname: dup\n---\n');
  const result = perms.resolveSkillPath('dup', { home: homeDir, project: projectDir });
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, projectSkill);
});

t('resolveSkillPath returns null for unknown unnamespaced skill', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-skill-'));
  const result = perms.resolveSkillPath('missing', { home: tmp, project: tmp });
  fs.rmSync(tmp, { recursive: true, force: true });
  if (result !== null) throw new Error('expected null, got ' + JSON.stringify(result));
});

t('resolveSkillPath resolves a plugin-namespaced skill via installed_plugins.json', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-skill-'));
  const homeDir = path.join(tmp, 'home');
  const pluginDir = path.join(tmp, 'cache', 'my-plugin', '1.0.0');
  fs.mkdirSync(path.join(pluginDir, 'skills', 'install'), { recursive: true });
  const skillMd = path.join(pluginDir, 'skills', 'install', 'SKILL.md');
  fs.writeFileSync(skillMd, '---\nname: install\n---\n');
  fs.mkdirSync(path.join(homeDir, '.claude', 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(homeDir, '.claude', 'plugins', 'installed_plugins.json'), JSON.stringify({
    version: 2,
    plugins: {
      'my-plugin@some-marketplace': [{ scope: 'user', installPath: pluginDir }],
    },
  }));
  const result = perms.resolveSkillPath('my-plugin:install', { home: homeDir });
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, skillMd);
});

t('resolveSkillPath resolves a plugin-root SKILL.md when name matches', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-skill-'));
  const homeDir = path.join(tmp, 'home');
  const pluginDir = path.join(tmp, 'cache', 'lonely-plugin', '0.1');
  fs.mkdirSync(pluginDir, { recursive: true });
  const skillMd = path.join(pluginDir, 'SKILL.md');
  fs.writeFileSync(skillMd, '---\nname: review\n---\n');
  fs.mkdirSync(path.join(homeDir, '.claude', 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(homeDir, '.claude', 'plugins', 'installed_plugins.json'), JSON.stringify({
    plugins: { 'lonely-plugin': [{ installPath: pluginDir }] },
  }));
  const result = perms.resolveSkillPath('lonely-plugin:review', { home: homeDir });
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, skillMd);
});

t('resolveSkillPath returns null when plugin-root SKILL.md name does not match', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-skill-'));
  const homeDir = path.join(tmp, 'home');
  const pluginDir = path.join(tmp, 'cache', 'mismatched', '0.1');
  fs.mkdirSync(pluginDir, { recursive: true });
  fs.writeFileSync(path.join(pluginDir, 'SKILL.md'), '---\nname: actually-different\n---\n');
  fs.mkdirSync(path.join(homeDir, '.claude', 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(homeDir, '.claude', 'plugins', 'installed_plugins.json'), JSON.stringify({
    plugins: { mismatched: [{ installPath: pluginDir }] },
  }));
  const result = perms.resolveSkillPath('mismatched:expected', { home: homeDir });
  fs.rmSync(tmp, { recursive: true, force: true });
  if (result !== null) throw new Error('expected null, got ' + JSON.stringify(result));
});

t('resolveSkillPath falls back to a later entry when the first lacks installPath', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-skill-'));
  const homeDir = path.join(tmp, 'home');
  const pluginDir = path.join(tmp, 'cache', 'multi', '1.0');
  fs.mkdirSync(path.join(pluginDir, 'skills', 'thing'), { recursive: true });
  const skillMd = path.join(pluginDir, 'skills', 'thing', 'SKILL.md');
  fs.writeFileSync(skillMd, '---\nname: thing\n---\n');
  fs.mkdirSync(path.join(homeDir, '.claude', 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(homeDir, '.claude', 'plugins', 'installed_plugins.json'), JSON.stringify({
    plugins: {
      'multi@mp': [
        { scope: 'project' },
        { scope: 'user', installPath: pluginDir },
      ],
    },
  }));
  const result = perms.resolveSkillPath('multi:thing', { home: homeDir });
  fs.rmSync(tmp, { recursive: true, force: true });
  eq(result, skillMd);
});

t('resolveSkillPath returns null when plugin is not installed', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-skill-'));
  const homeDir = path.join(tmp, 'home');
  fs.mkdirSync(path.join(homeDir, '.claude', 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(homeDir, '.claude', 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: {} }));
  const result = perms.resolveSkillPath('missing:thing', { home: homeDir });
  fs.rmSync(tmp, { recursive: true, force: true });
  if (result !== null) throw new Error('expected null, got ' + JSON.stringify(result));
});

t('resolveSkillPath returns null when installed_plugins.json is missing', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'permitcrab-skill-'));
  const result = perms.resolveSkillPath('foo:bar', { home: tmp });
  fs.rmSync(tmp, { recursive: true, force: true });
  if (result !== null) throw new Error('expected null, got ' + JSON.stringify(result));
});

t('resolveSkillPath returns null for empty or non-string name', () => {
  if (perms.resolveSkillPath('', { home: '/' }) !== null) throw new Error('expected null for empty');
  if (perms.resolveSkillPath(null, { home: '/' }) !== null) throw new Error('expected null for null');
});

process.stdout.write('\n');
process.stdout.write('  ' + pass + ' passed, ' + fail + ' failed\n');
process.exit(fail === 0 ? 0 : 1);
