'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');

function readStdin() {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) { resolve(''); return; }
    let buf = '';
    let settled = false;
    const done = (val) => { if (!settled) { settled = true; resolve(val); } };
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (chunk) => { buf += chunk; });
    process.stdin.on('end', () => done(buf));
    process.stdin.on('error', () => done(buf));
    setTimeout(() => done(buf), 2000).unref();
  });
}

function parseToolCall(stdin) {
  let obj = {};
  if (stdin && stdin.trim().length > 0) {
    try { obj = JSON.parse(stdin); } catch (_err) { obj = {}; }
  }
  const toolName = (obj && typeof obj.tool_name === 'string') ? obj.tool_name : '';
  const input = (obj && obj.tool_input && typeof obj.tool_input === 'object') ? obj.tool_input : {};
  let toolType = '';
  switch (toolName) {
    case 'Bash': toolType = 'bash'; break;
    case 'Read': toolType = 'read'; break;
    case 'Write': toolType = 'write'; break;
    case 'Edit':
    case 'NotebookEdit': toolType = 'edit'; break;
    default: toolType = '';
  }
  return { toolName, toolType, input, raw: obj };
}

function emit(decision, message) {
  if (decision === 'passthrough') return;
  if (decision === 'approve') {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PermissionRequest',
        decision: { behavior: 'allow' },
      },
    }));
    return;
  }
  if (decision === 'deny') {
    const msg = (typeof message === 'string' && message.length > 0)
      ? message
      : 'Blocked by permitcrab permissions resolver';
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PermissionRequest',
        decision: { behavior: 'deny', message: msg },
      },
    }));
  }
}

function logSecurity(line) {
  try {
    const dir = path.join(os.homedir(), '.permitcrab');
    fs.mkdirSync(dir, { recursive: true });
    const ts = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    fs.appendFileSync(path.join(dir, 'security.log'), '[' + ts + '] ' + line + '\n');
  } catch (_err) {
    // best effort; never throw
  }
}

module.exports = { readStdin, parseToolCall, emit, logSecurity };
