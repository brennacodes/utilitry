'use strict';

const FENCE = '---';

function splitDocument(text) {
  const lines = text.split('\n');
  if (lines.length === 0 || lines[0].trim() !== FENCE) {
    return { yaml: '', body: text };
  }
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === FENCE) {
      const yaml = lines.slice(1, i).join('\n');
      const body = lines.slice(i + 1).join('\n');
      return { yaml, body };
    }
  }
  throw new Error('frontmatter: opening fence found but no closing fence');
}

function unquote(value) {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  if (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) {
    return trimmed.slice(1, -1).replace(/''/g, "'");
  }
  return trimmed;
}

function parseFlowSequence(text) {
  const inner = text.trim().slice(1, -1).trim();
  if (!inner) return [];
  const items = [];
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (quote) {
      if (c === quote && inner[i - 1] !== '\\') quote = null;
      continue;
    }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') depth--;
    else if (c === ',' && depth === 0) {
      items.push(unquote(inner.slice(start, i)));
      start = i + 1;
    }
  }
  items.push(unquote(inner.slice(start)));
  return items.filter((s) => s.length > 0);
}

function indentOf(line) {
  let i = 0;
  while (i < line.length && line[i] === ' ') i++;
  return i;
}

function isQuoted(raw) {
  const t = raw.trim();
  if (t.length < 2) return false;
  return (t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"));
}

function coerceScalar(raw, value) {
  if (typeof value !== 'string') return value;
  if (isQuoted(raw)) return value;
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}

function parse(text) {
  const { yaml, body } = splitDocument(text);
  const fields = {};
  if (!yaml.trim()) return { fields, body };
  const lines = yaml.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const stripped = raw.replace(/\s+$/, '');
    if (stripped.trim() === '' || stripped.trim().startsWith('#')) continue;
    if (indentOf(stripped) !== 0) {
      throw new Error(`frontmatter: unexpected indented line outside a block context: "${raw}"`);
    }
    const colon = stripped.indexOf(':');
    if (colon === -1) {
      throw new Error(`frontmatter: line missing colon: "${raw}"`);
    }
    const key = stripped.slice(0, colon).trim();
    const rest = stripped.slice(colon + 1).trim();
    if (rest === '') {
      const items = [];
      let j = i + 1;
      while (j < lines.length) {
        const cur = lines[j];
        if (cur.trim() === '') { j++; continue; }
        const ind = indentOf(cur);
        if (ind === 0) break;
        const after = cur.slice(ind);
        if (!after.startsWith('- ')) {
          throw new Error(`frontmatter: expected "- " sequence item under "${key}": "${cur}"`);
        }
        items.push(unquote(after.slice(2)));
        j++;
      }
      fields[key] = items;
      i = j - 1;
      continue;
    }
    if (rest.startsWith('[')) {
      if (!rest.endsWith(']')) {
        throw new Error(`frontmatter: flow sequence not closed on "${key}"`);
      }
      fields[key] = parseFlowSequence(rest);
      continue;
    }
    fields[key] = coerceScalar(rest, unquote(rest));
  }
  return { fields, body };
}

function needsQuoting(s) {
  if (typeof s !== 'string') return false;
  if (s === '') return true;
  if (/^(true|false|null|~|yes|no|on|off)$/i.test(s)) return true;
  if (/^-?\d+(\.\d+)?$/.test(s)) return true;
  if (/^\s|\s$/.test(s)) return true;
  if (/[\n\r\t]/.test(s)) return true;
  if (/:\s/.test(s)) return true;
  if (/:$/.test(s)) return true;
  if (/^[!&*?|>%@`#\[\]{},'"-]/.test(s)) return true;
  if (/[\[\]{},]/.test(s)) return true;
  return false;
}

function emitScalar(s) {
  if (s === null || s === undefined) return 'null';
  if (typeof s !== 'string') return String(s);
  if (needsQuoting(s)) return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  return s;
}

function emitList(key, items, out) {
  if (items.length === 0) {
    out.push(`${key}: []`);
    return;
  }
  out.push(`${key}:`);
  for (const item of items) {
    out.push(`  - ${emitScalar(item)}`);
  }
}

function stringify(fields, body) {
  const out = [FENCE];
  for (const [key, value] of Object.entries(fields)) {
    if (Array.isArray(value)) {
      emitList(key, value, out);
    } else {
      out.push(`${key}: ${emitScalar(value)}`);
    }
  }
  out.push(FENCE);
  const trailingBody = body === undefined ? '' : body;
  return out.join('\n') + '\n' + trailingBody;
}

module.exports = { parse, stringify };
