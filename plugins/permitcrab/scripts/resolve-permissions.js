#!/usr/bin/env node
'use strict';

const path = require('path');
const fs = require('fs');
const { readStdin, parseToolCall, emit } = require(path.join(__dirname, 'lib', 'io'));
const perms = require(path.join(__dirname, 'lib', 'permissions'));

(async () => {
  let toolType = process.argv[2] || '';
  const skillDirArg = process.argv[3] || '';
  if (!toolType) return;

  const raw = await readStdin();
  const call = parseToolCall(raw);

  if (!/^(read|write|edit|bash)$/.test(toolType)) {
    if (call.toolType) {
      toolType = call.toolType;
    } else {
      return;
    }
  }

  if (toolType === 'bash') {
    const cmd = (call.input && typeof call.input.command === 'string') ? call.input.command : '';
    if (!cmd) return;
  } else {
    const fp = (call.input && typeof call.input.file_path === 'string') ? call.input.file_path : '';
    if (!fp) return;
    const canon = perms.canonicalPath(fp);
    if (!canon) return;
  }

  const safety = perms.safetyChecks(toolType, call.input);
  if (safety && safety.decision === 'deny') {
    emit('deny', safety.message);
    return;
  }

  let skillMd = '';
  if (skillDirArg) {
    skillMd = path.join(skillDirArg, 'SKILL.md');
  } else {
    const transcriptPath = (call.raw && typeof call.raw.transcript_path === 'string') ? call.raw.transcript_path : '';
    if (!transcriptPath) return;
    const attribution = perms.findActiveSkill(transcriptPath);
    if (!attribution) return;
    const project = process.env.CLAUDE_PROJECT_DIR || (call.raw && typeof call.raw.cwd === 'string' ? call.raw.cwd : '');
    const resolved = perms.resolveSkillPath(attribution, { project });
    if (!resolved) return;
    skillMd = resolved;
  }

  if (!fs.existsSync(skillMd)) return;

  const loaded = perms.loadFromSkillMd(skillMd);
  if (!loaded) return;

  const verdict = perms.evaluate(loaded, { toolType, input: call.input });

  if (verdict === 'approve') {
    emit('approve');
    return;
  }
  if (verdict === 'deny' || verdict === 'conflict') {
    emit('deny', 'Blocked by permitcrab permissions resolver');
    return;
  }
})().catch(() => {
  process.exit(0);
});
