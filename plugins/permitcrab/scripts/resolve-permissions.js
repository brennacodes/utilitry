#!/usr/bin/env node
'use strict';

const path = require('path');
const fs = require('fs');
const { readStdin, parseToolCall, emit, logSecurity } = require(path.join(__dirname, 'lib', 'io'));
const perms = require(path.join(__dirname, 'lib', 'permissions'));

const DEBUG = process.env.PERMITCRAB_DEBUG === '1';
let debugLogPath = '';
if (DEBUG) {
  const projectDir = process.env.CLAUDE_PROJECT_DIR || '.';
  debugLogPath = path.join(projectDir, '.claude', 'local', 'permitcrab-debug.log');
  try { fs.mkdirSync(path.dirname(debugLogPath), { recursive: true }); } catch (_err) {}
}

function debug(msg) {
  if (!DEBUG || !debugLogPath) return;
  try {
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    fs.appendFileSync(debugLogPath, '[' + hh + ':' + mm + ':' + ss + '] ' + msg + '\n');
  } catch (_err) {}
}

(async () => {
  let toolType = process.argv[2] || '';
  const skillDir = process.argv[3] || '';
  if (!toolType) return;

  const raw = await readStdin();
  const call = parseToolCall(raw);

  debug('-- ' + toolType + ' request --');

  if (!/^(read|write|edit|bash)$/.test(toolType)) {
    if (call.toolType) {
      debug('derived TOOL_TYPE=' + call.toolType + ' from stdin tool_name=' + call.toolName);
      toolType = call.toolType;
    } else {
      debug("could not derive tool type (tool_name='" + call.toolName + "', arg='" + (process.argv[2] || '') + "'), pass through");
      return;
    }
  }

  if (toolType === 'bash') {
    const cmd = (call.input && typeof call.input.command === 'string') ? call.input.command : '';
    if (!cmd) { debug('empty command, skip'); return; }
    debug('command: ' + cmd);
  } else {
    const fp = (call.input && typeof call.input.file_path === 'string') ? call.input.file_path : '';
    if (!fp) { debug('empty file_path, skip'); return; }
    debug('file_path: ' + fp);
    const canon = perms.canonicalPath(fp);
    if (!canon) { debug('canonical_path failed'); return; }
    debug('canonical: ' + canon);
  }

  const safety = perms.safetyChecks(toolType, call.input);
  if (safety && safety.decision === 'deny') {
    debug('DENY: ' + safety.message);
    emit('deny', safety.message);
    return;
  }

  if (!skillDir) { debug('no skill dir provided, pass through'); return; }

  const skillMd = path.join(skillDir, 'SKILL.md');
  if (!fs.existsSync(skillMd)) { debug('no SKILL.md at ' + skillMd + ', pass through'); return; }

  debug('loading permissions from: ' + skillMd);
  const loaded = perms.loadFromSkillMd(skillMd);
  if (!loaded) { debug('no permissions in SKILL.md or parse failed, pass through'); return; }

  debug('checking permissions from SKILL.md');
  const verdict = perms.evaluate(loaded, { toolType, input: call.input });

  if (verdict === 'approve') {
    debug('APPROVE');
    emit('approve');
    return;
  }
  if (verdict === 'deny' || verdict === 'conflict') {
    debug('DENY: Blocked by permitcrab permissions resolver');
    emit('deny', 'Blocked by permitcrab permissions resolver');
    return;
  }

  debug('no match in SKILL.md permissions, passing through');
})().catch((err) => {
  try { logSecurity('ERROR ' + (process.argv[1] || 'resolve-permissions.js') + ': ' + (err && (err.stack || err.message) || String(err))); } catch (_e) {}
  process.exit(0);
});
