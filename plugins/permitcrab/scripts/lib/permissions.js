'use strict';

const fs = require('fs');
const path = require('path');
const yaml = require('./js-yaml');

const LITERAL_STRIP = /[.*+?^$(){}\[\]|\\]/g;

function loadFromSkillMd(skillMdPath) {
  let text;
  try {
    text = fs.readFileSync(skillMdPath, 'utf8');
  } catch (_err) {
    return null;
  }

  if (!text.startsWith('---\n') && !text.startsWith('---\r\n')) {
    return null;
  }

  const afterOpen = text.slice(text.indexOf('\n') + 1);
  const closeIdx = afterOpen.indexOf('\n---');
  if (closeIdx === -1) return null;
  const frontmatter = afterOpen.slice(0, closeIdx);

  let parsed;
  try {
    parsed = yaml.load(frontmatter, { schema: yaml.FAILSAFE_SCHEMA });
  } catch (_err) {
    return null;
  }

  if (!parsed || typeof parsed !== 'object' || !parsed.permissions) return null;

  return normalize(parsed.permissions);
}

function normalize(raw) {
  const out = {
    allow: { bash: [], paths: [] },
    deny: { bash: [], paths: [] },
  };

  if (!raw || typeof raw !== 'object') return out;

  // Today's SKILL.md format is a flat `permissions:` block with `bash:` and
  // `paths:` directly under it. Treat that as the allow side.
  if (Array.isArray(raw.bash)) out.allow.bash = raw.bash.filter((x) => typeof x === 'string');
  if (Array.isArray(raw.paths)) {
    out.allow.paths = raw.paths
      .filter((p) => p && typeof p === 'object' && typeof p.pattern === 'string')
      .map((p) => ({ pattern: p.pattern, access: typeof p.access === 'string' ? p.access : '' }));
  }

  if (raw.allow && typeof raw.allow === 'object') {
    if (Array.isArray(raw.allow.bash)) {
      out.allow.bash = raw.allow.bash.filter((x) => typeof x === 'string');
    }
    if (Array.isArray(raw.allow.paths)) {
      out.allow.paths = raw.allow.paths
        .filter((p) => p && typeof p === 'object' && typeof p.pattern === 'string')
        .map((p) => ({ pattern: p.pattern, access: typeof p.access === 'string' ? p.access : '' }));
    }
  }

  if (raw.deny && typeof raw.deny === 'object') {
    if (Array.isArray(raw.deny.bash)) {
      out.deny.bash = raw.deny.bash.filter((x) => typeof x === 'string');
    }
    if (Array.isArray(raw.deny.paths)) {
      out.deny.paths = raw.deny.paths
        .filter((p) => p && typeof p === 'object' && typeof p.pattern === 'string')
        .map((p) => ({ pattern: p.pattern, access: typeof p.access === 'string' ? p.access : '' }));
    }
  }

  return out;
}

function safetyChecks(toolType, input) {
  if (toolType === 'bash') {
    const cmd = (input && typeof input.command === 'string') ? input.command : '';
    if (!cmd) return null;
    if (cmd.indexOf('\n') !== -1 || cmd.indexOf('\r') !== -1 || /[;|&`]|\$\(|>/.test(cmd)) {
      return {
        decision: 'deny',
        message: 'Command contains shell operators (;, &, |, `, $(), redirects, or embedded newlines) which cannot be auto-approved. Split into separate Bash tool calls - one command per call.',
      };
    }
    if (/^find\s/.test(cmd) && /\s-(exec|execdir|delete|ok)\b/.test(cmd)) {
      return {
        decision: 'deny',
        message: 'find with -exec, -execdir, -delete, or -ok cannot be auto-approved. Use find without these flags, or run the command with manual approval.',
      };
    }
    return null;
  }

  const filePath = (input && typeof input.file_path === 'string') ? input.file_path : '';
  if (!filePath) return null;
  const canon = canonicalPath(filePath);
  if (!canon) return null;
  if (/[\x00;&|`]|\$\(/.test(canon)) {
    return {
      decision: 'deny',
      message: 'File path contains suspicious characters (shell operators or null bytes). Use a clean file path without special characters.',
    };
  }
  return null;
}

function isNonLiteralBashPattern(p) {
  return p.replace(LITERAL_STRIP, '').length === 0;
}

function evaluate(perms, request) {
  if (!perms) return 'nomatch';
  const { toolType, input } = request || {};
  const allow = matchSide(perms.allow, toolType, input);
  const deny = matchSide(perms.deny, toolType, input);
  if (allow && deny) return 'conflict';
  if (deny) return 'deny';
  if (allow) return 'approve';
  return 'nomatch';
}

function matchSide(side, toolType, input) {
  if (!side) return false;
  if (toolType === 'bash') {
    const cmd = (input && typeof input.command === 'string') ? input.command : '';
    if (!cmd) return false;
    for (const pat of side.bash || []) {
      if (isNonLiteralBashPattern(pat)) continue;
      let re;
      try { re = new RegExp(pat); } catch (_err) { continue; }
      if (re.test(cmd)) return true;
    }
    return false;
  }

  const filePath = (input && typeof input.file_path === 'string') ? input.file_path : '';
  if (!filePath) return false;
  const canon = canonicalPath(filePath);
  if (!canon) return false;
  let accessFilter;
  if (toolType === 'read') accessFilter = /^(read|both)$/;
  else if (toolType === 'write' || toolType === 'edit') accessFilter = /^(write|both)$/;
  else return false;

  for (const entry of side.paths || []) {
    if (!accessFilter.test(entry.access)) continue;
    let regex;
    try { regex = new RegExp('(^|/)' + globToRegex(entry.pattern) + '$'); }
    catch (_err) { continue; }
    if (regex.test(canon)) return true;
  }
  return false;
}

function globToRegex(glob) {
  let regex = '';
  let i = 0;
  const len = glob.length;
  while (i < len) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      regex += '.*';
      i += 2;
      if (glob[i] === '/') {
        i += 1;
        regex += '(.*/)?';
      }
    } else if (c === '*') {
      regex += '[^/]*';
      i += 1;
    } else if (c === '?') {
      regex += '[^/]';
      i += 1;
    } else if (c === '.') {
      regex += '\\.';
      i += 1;
    } else if (/[+()\[\]{}^$|]/.test(c)) {
      regex += '\\' + c;
      i += 1;
    } else {
      regex += c;
      i += 1;
    }
  }
  return regex;
}

function canonicalPath(p) {
  if (typeof p !== 'string' || p.length === 0) return '';
  let resolved;
  try { resolved = path.resolve(p); } catch (_err) { return ''; }
  try {
    return fs.realpathSync.native(resolved);
  } catch (_err) {
    // Match realpath -m: resolve the longest existing prefix (following any
    // symlinks along the way) then append the unresolved tail lexically.
    // Without this, a symlink in a non-leaf component goes unfollowed when
    // the leaf doesn't exist.
    const tail = [];
    let prefix = resolved;
    while (prefix !== path.dirname(prefix)) {
      try {
        const realPrefix = fs.realpathSync.native(prefix);
        return tail.length === 0 ? realPrefix : path.join(realPrefix, ...tail);
      } catch (_e) {
        tail.unshift(path.basename(prefix));
        prefix = path.dirname(prefix);
      }
    }
    // Reached the filesystem root without finding an existing prefix.
    return resolved;
  }
}

module.exports = {
  loadFromSkillMd,
  evaluate,
  safetyChecks,
  globToRegex,
  canonicalPath,
};
