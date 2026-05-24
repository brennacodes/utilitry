#!/usr/bin/env node
'use strict';

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => { buf += chunk; });
process.stdin.on('end', () => {
  if (!buf.trim()) { process.stdout.write('passthrough'); return; }
  try {
    const obj = JSON.parse(buf);
    const behavior = obj && obj.hookSpecificOutput && obj.hookSpecificOutput.decision && obj.hookSpecificOutput.decision.behavior;
    process.stdout.write(behavior || 'passthrough');
  } catch (_err) {
    process.stdout.write('passthrough');
  }
});
