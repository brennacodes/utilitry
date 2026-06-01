'use strict';

const fs = require('fs');
const os = require('os');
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
    const effectivePattern = canonicalizePattern(entry.pattern);
    let regex;
    try { regex = new RegExp('(^|/)' + globToRegex(effectivePattern) + '$'); }
    catch (_err) { continue; }
    if (regex.test(canon)) return true;
  }
  return false;
}

function canonicalizePattern(pattern) {
  if (typeof pattern !== 'string' || pattern.length === 0) return pattern;
  if (pattern[0] !== '/') return pattern;
  const trailingSlash = pattern.length > 1 && pattern[pattern.length - 1] === '/';
  const parts = pattern.split('/');
  let splitIdx = parts.length;
  for (let i = 0; i < parts.length; i++) {
    if (/[*?\[\]]/.test(parts[i])) { splitIdx = i; break; }
  }
  const literalPrefix = parts.slice(0, splitIdx).join('/') || '/';
  const tail = parts.slice(splitIdx).join('/');
  const canonical = canonicalPath(literalPrefix);
  if (!canonical) return pattern;
  let result;
  if (!tail) result = canonical;
  else if (canonical === '/') result = '/' + tail;
  else result = canonical + '/' + tail;
  if (trailingSlash && result[result.length - 1] !== '/') result += '/';
  return result;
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

function findActiveSkill(transcriptPath) {
  if (typeof transcriptPath !== 'string' || transcriptPath.length === 0) return null;
  let text;
  try { text = fs.readFileSync(transcriptPath, 'utf8'); } catch (_err) { return null; }
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line) continue;
    let entry;
    try { entry = JSON.parse(line); } catch (_err) { continue; }
    if (!entry) continue;
    if (entry.type === 'assistant' && typeof entry.attributionSkill === 'string' && entry.attributionSkill.length > 0) {
      return entry.attributionSkill;
    }
    if (entry.type === 'user') {
      const name = extractSlashCommandName(entry);
      if (name) return name;
    }
  }
  return null;
}

function extractSlashCommandName(userEntry) {
  const msg = userEntry && userEntry.message;
  if (!msg) return null;
  const texts = [];
  if (typeof msg.content === 'string') {
    texts.push(msg.content);
  } else if (Array.isArray(msg.content)) {
    for (const block of msg.content) {
      if (block && typeof block.text === 'string') texts.push(block.text);
    }
  }
  for (const t of texts) {
    const m = t.match(/<command-name>\/([^<\s]+)<\/command-name>/);
    if (m && m[1]) return m[1];
  }
  return null;
}

function findAttributionSkillInTranscript(transcriptPath, matcher) {
  if (typeof transcriptPath !== 'string' || transcriptPath.length === 0) return null;
  if (!matcher || typeof matcher !== 'object') return null;
  const toolUseId = typeof matcher.toolUseId === 'string' ? matcher.toolUseId : '';
  const toolName = typeof matcher.toolName === 'string' ? matcher.toolName : '';
  const toolInput = (matcher.toolInput && typeof matcher.toolInput === 'object') ? matcher.toolInput : null;
  const canMatchById = toolUseId.length > 0;
  const canMatchByInput = toolName.length > 0 && toolInput !== null;
  if (!canMatchById && !canMatchByInput) return null;

  let text;
  try {
    text = fs.readFileSync(transcriptPath, 'utf8');
  } catch (_err) {
    return null;
  }
  const lines = text.split('\n');
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line) continue;
    let entry;
    try { entry = JSON.parse(line); } catch (_err) { continue; }
    if (!entry || entry.type !== 'assistant') continue;
    const content = entry.message && Array.isArray(entry.message.content) ? entry.message.content : null;
    if (!content) continue;
    let matched = false;
    for (const block of content) {
      if (!block || block.type !== 'tool_use') continue;
      if (canMatchById && block.id === toolUseId) { matched = true; break; }
      if (canMatchByInput && block.name === toolName && deepEqual(block.input, toolInput)) { matched = true; break; }
    }
    if (!matched) continue;
    return typeof entry.attributionSkill === 'string' && entry.attributionSkill.length > 0
      ? entry.attributionSkill
      : null;
  }
  return null;
}

function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const aIsArr = Array.isArray(a);
  if (aIsArr !== Array.isArray(b)) return false;
  if (aIsArr) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], b[i])) return false;
    return true;
  }
  const ak = Object.keys(a);
  const bk = Object.keys(b);
  if (ak.length !== bk.length) return false;
  for (const k of ak) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!deepEqual(a[k], b[k])) return false;
  }
  return true;
}

function resolveSkillPath(name, opts) {
  if (typeof name !== 'string' || name.length === 0) return null;
  const home = (opts && opts.home) || os.homedir();
  const project = (opts && opts.project) || '';

  const colon = name.indexOf(':');
  if (colon !== -1) {
    const pluginId = name.slice(0, colon);
    const subdir = name.slice(colon + 1);
    if (!pluginId || !subdir) return null;
    return resolvePluginSkillPath(pluginId, subdir, home);
  }

  const candidates = [];
  if (project) candidates.push(path.join(project, '.claude', 'skills', name, 'SKILL.md'));
  if (home) candidates.push(path.join(home, '.claude', 'skills', name, 'SKILL.md'));
  for (const candidate of candidates) {
    try { if (fs.existsSync(candidate)) return candidate; } catch (_err) {}
  }
  return null;
}

function resolvePluginSkillPath(pluginId, subdir, home) {
  const registry = path.join(home, '.claude', 'plugins', 'installed_plugins.json');
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(registry, 'utf8'));
  } catch (_err) {
    return null;
  }
  if (!parsed || !parsed.plugins || typeof parsed.plugins !== 'object') return null;
  let installPath = null;
  for (const key of Object.keys(parsed.plugins)) {
    const left = key.split('@', 1)[0];
    if (left !== pluginId) continue;
    const entries = parsed.plugins[key];
    if (!Array.isArray(entries)) continue;
    for (const entry of entries) {
      if (entry && typeof entry.installPath === 'string' && entry.installPath.length > 0) {
        installPath = entry.installPath;
        break;
      }
    }
    if (installPath) break;
  }
  if (!installPath) return null;
  const skillSubdir = path.join(installPath, 'skills', subdir, 'SKILL.md');
  try { if (fs.existsSync(skillSubdir)) return skillSubdir; } catch (_err) {}
  const rootSkill = path.join(installPath, 'SKILL.md');
  try {
    if (fs.existsSync(rootSkill) && skillRootNameEquals(rootSkill, subdir)) return rootSkill;
  } catch (_err) {}
  return null;
}

function skillRootNameEquals(skillMdPath, expectedName) {
  let text;
  try { text = fs.readFileSync(skillMdPath, 'utf8'); } catch (_err) { return false; }
  if (!text.startsWith('---\n') && !text.startsWith('---\r\n')) return false;
  const afterOpen = text.slice(text.indexOf('\n') + 1);
  const closeIdx = afterOpen.indexOf('\n---');
  if (closeIdx === -1) return false;
  const frontmatter = afterOpen.slice(0, closeIdx);
  let parsed;
  try { parsed = yaml.load(frontmatter, { schema: yaml.FAILSAFE_SCHEMA }); } catch (_err) { return false; }
  return parsed && typeof parsed === 'object' && parsed.name === expectedName;
}

module.exports = {
  loadFromSkillMd,
  evaluate,
  safetyChecks,
  globToRegex,
  canonicalPath,
  canonicalizePattern,
  findAttributionSkillInTranscript,
  findActiveSkill,
  resolveSkillPath,
};
