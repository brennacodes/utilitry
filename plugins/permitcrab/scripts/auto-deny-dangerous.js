#!/usr/bin/env node
'use strict';

const path = require('path');
const { readStdin, parseToolCall, emit, logSecurity } = require(path.join(__dirname, 'lib', 'io'));

// Each entry mirrors a pattern from the original bash DANGEROUS_PATTERNS array,
// rewritten from POSIX ERE (notably `[[:space:]]`) to JS regex. Patterns are
// applied case-insensitively to a whitespace-normalized command, matching the
// original behavior.
const DANGEROUS_PATTERNS = [
  /^rm\s.*\s+\/\s*$/i,
  /^rm\s.*\s+~\s*$/i,
  /^rm\s.*\s+\.\s*$/i,
  /^rm\s+\/\s*$/i,
  /^rm\s+~\s*$/i,
  /rm\s.*--no-preserve-root/i,
  /\/bin\/rm\s+-[rRfF]/i,
  /\\rm\s+-[rRfF]/i,

  />\s*\/dev\/sd/i,
  />\s*\/dev\/nvme/i,
  /mkfs\./i,
  /dd\s+if=/i,
  /wipefs/i,
  /shred\s/i,

  /:\(\)\{.*:\|:.*\};:/i,
  /while\s+true.*fork/i,

  /chmod\s+-R\s+777\s+\//i,
  /chmod\s+777\s+-R\s+\//i,
  /chown\s+-R\s+.*\s+\//i,

  /sudo\s+rm/i,
  /sudo\s+chmod/i,
  /sudo\s+chown/i,
  /sudo\s+dd/i,
  /sudo\s+mkfs/i,
  /sudo\s+bash/i,
  /sudo\s+sh/i,

  /git\s+push.*--force.*main/i,
  /git\s+push.*--force.*master/i,
  /git\s+push.*-f\s.*main/i,
  /git\s+push.*-f\s.*master/i,
  /git\s+push\s+-f\s+origin\s+main/i,
  /git\s+push\s+-f\s+origin\s+master/i,
  /git\s+reset\s+--hard\s+origin\/main/i,
  /git\s+reset\s+--hard\s+origin\/master/i,

  /DROP\s+DATABASE/i,
  /DROP\s+TABLE/i,
  /TRUNCATE\s/i,
  /DELETE\s+FROM.*WHERE\s+1\s*=\s*1/i,
  /DELETE\s+FROM.*WHERE\s+true/i,

  /curl\s.*\|\s*bash/i,
  /curl\s.*\|\s*sh/i,
  /wget\s.*\|\s*bash/i,
  /wget\s.*\|\s*sh/i,
  /curl\s.*\|\s*sudo/i,
  /wget\s.*\|\s*sudo/i,

  /base64\s.*--decode.*\|\s*bash/i,
  /base64\s+-d.*\|\s*bash/i,

  /eval\s+\$\(/i,
  /\$\(.*\)\s*\|\s*bash/i,

  /nc\s+-e/i,
  /netcat\s+-e/i,
  /ncat\s+-e/i,

  /kill\s+-9\s+-1/i,
  /killall\s+-9/i,
  /pkill\s+-9\s+/i,

  /history\s+-c/i,
  /history\s+-w/i,
  />\s*~\/\.bash_history/i,
  /rm.*\.bash_history/i,

  /export\s+PATH=\//i,
  /export\s+LD_PRELOAD/i,
  /export\s+LD_LIBRARY_PATH/i,
];

(async () => {
  const raw = await readStdin();
  const call = parseToolCall(raw);
  const command = (call.input && typeof call.input.command === 'string') ? call.input.command : '';
  if (!command) return;

  const normalized = command.replace(/\s+/g, ' ').replace(/^ /, '').replace(/ $/, '');

  for (const pat of DANGEROUS_PATTERNS) {
    if (pat.test(normalized)) {
      logSecurity('BLOCKED: ' + command + ' (pattern: ' + pat.source + ')');
      emit('deny', 'Blocked: Potentially dangerous command matching security pattern');
      process.exit(2);
    }
  }
})().catch((err) => {
  try { logSecurity('ERROR ' + (process.argv[1] || 'auto-deny-dangerous.js') + ': ' + (err && (err.stack || err.message) || String(err))); } catch (_e) {}
  process.exit(0);
});
