const FENCE = '---';

function isFence(line) {
  return line.trim() === FENCE;
}

function splitFrontmatter(text) {
  const lines = text.split('\n');
  if (lines.length === 0 || !isFence(lines[0])) {
    return { yaml: '', body: text };
  }
  for (let i = 1; i < lines.length; i++) {
    if (isFence(lines[i])) {
      const yaml = lines.slice(1, i).join('\n');
      const body = lines.slice(i + 1).join('\n');
      return { yaml, body };
    }
  }
  return { yaml: '', body: text };
}

function parseScalar(s) {
  const t = s.trim();
  if (t === '' || t === '~' || t.toLowerCase() === 'null') return null;
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (/^-?\d+$/.test(t)) return parseInt(t, 10);
  if (/^-?\d+\.\d+$/.test(t)) return parseFloat(t);
  if (t.startsWith('"') && t.endsWith('"') && t.length >= 2) {
    return t.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  if (t.startsWith("'") && t.endsWith("'") && t.length >= 2) {
    return t.slice(1, -1).replace(/''/g, "'");
  }
  return t;
}

function parseFlow(s) {
  const t = s.trim();
  if (t.startsWith('[') && t.endsWith(']')) {
    const inner = t.slice(1, -1).trim();
    if (inner === '') return [];
    return splitFlowItems(inner).map(parseFlowValue);
  }
  if (t.startsWith('{') && t.endsWith('}')) {
    const inner = t.slice(1, -1).trim();
    if (inner === '') return {};
    const obj = {};
    for (const pair of splitFlowItems(inner)) {
      const colon = findFlowColon(pair);
      if (colon === -1) {
        obj[pair.trim()] = null;
      } else {
        const k = pair.slice(0, colon).trim();
        const v = pair.slice(colon + 1).trim();
        obj[k] = parseFlowValue(v);
      }
    }
    return obj;
  }
  return parseScalar(s);
}

function parseFlowValue(s) {
  const t = s.trim();
  if (t.startsWith('[') || t.startsWith('{')) return parseFlow(t);
  return parseScalar(t);
}

function splitFlowItems(s) {
  const out = [];
  let depth = 0;
  let inQuote = null;
  let start = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuote) {
      if (c === inQuote && s[i - 1] !== '\\') inQuote = null;
      continue;
    }
    if (c === '"' || c === "'") {
      inQuote = c;
      continue;
    }
    if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') depth--;
    else if (c === ',' && depth === 0) {
      out.push(s.slice(start, i));
      start = i + 1;
    }
  }
  out.push(s.slice(start));
  return out.map((x) => x.trim()).filter((x) => x.length > 0);
}

function findFlowColon(s) {
  let depth = 0;
  let inQuote = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuote) {
      if (c === inQuote && s[i - 1] !== '\\') inQuote = null;
      continue;
    }
    if (c === '"' || c === "'") {
      inQuote = c;
      continue;
    }
    if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') depth--;
    else if (c === ':' && depth === 0) return i;
  }
  return -1;
}

function indentOf(line) {
  let i = 0;
  while (i < line.length && line[i] === ' ') i++;
  return i;
}

function stripComment(line) {
  // Remove unquoted # comments. Conservative: only strip if # is preceded
  // by whitespace and is not inside quotes.
  let inQuote = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuote) {
      if (c === inQuote && line[i - 1] !== '\\') inQuote = null;
      continue;
    }
    if (c === '"' || c === "'") {
      inQuote = c;
      continue;
    }
    if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i).replace(/\s+$/, '');
    }
  }
  return line;
}

function parseBlock(lines, startIdx, baseIndent) {
  // Returns { value, nextIdx }. Detects sequence vs mapping by the first
  // non-blank/non-comment line at indent > baseIndent.
  let i = startIdx;
  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed.startsWith('#')) { i++; continue; }
    const ind = indentOf(raw);
    if (ind <= baseIndent) {
      return { value: null, nextIdx: startIdx };
    }
    if (stripComment(raw).slice(ind).startsWith('- ') || stripComment(raw).slice(ind) === '-') {
      return parseBlockSeq(lines, i, ind);
    }
    return parseBlockMap(lines, i, ind);
  }
  return { value: null, nextIdx: startIdx };
}

function parseBlockSeq(lines, startIdx, indent) {
  const out = [];
  let i = startIdx;
  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed.startsWith('#')) { i++; continue; }
    const ind = indentOf(raw);
    if (ind < indent) break;
    if (ind > indent) {
      // Unexpected over-indent; treat as end.
      break;
    }
    const stripped = stripComment(raw);
    const afterDash = stripped.slice(ind + 1).replace(/^ /, '');
    if (afterDash === '') {
      // Empty item header, look for nested block on next lines.
      const nested = parseBlock(lines, i + 1, ind);
      out.push(nested.value ?? null);
      i = nested.nextIdx;
      continue;
    }
    if (afterDash.startsWith('{') || afterDash.startsWith('[')) {
      out.push(parseFlow(afterDash));
      i++;
      continue;
    }
    // Inline mapping or scalar on the dash line.
    const colon = findFlowColon(afterDash);
    if (colon !== -1) {
      // First mapping entry inline; remaining keys at deeper indent.
      const k = afterDash.slice(0, colon).trim();
      const rest = afterDash.slice(colon + 1).trim();
      const item = {};
      if (rest === '') {
        const nested = parseBlock(lines, i + 1, ind + 2);
        item[k] = nested.value;
        i = nested.nextIdx;
      } else if (rest.startsWith('[') || rest.startsWith('{')) {
        item[k] = parseFlow(rest);
        i++;
      } else {
        item[k] = parseScalar(rest);
        i++;
      }
      // Continue reading sibling keys at ind + 2 (or wherever they sit).
      while (i < lines.length) {
        const r2 = lines[i];
        const t2 = r2.trim();
        if (t2 === '' || t2.startsWith('#')) { i++; continue; }
        const ind2 = indentOf(r2);
        if (ind2 <= ind) break;
        // Detect new sequence item belonging to outer sequence.
        const s2 = stripComment(r2);
        if (s2.slice(ind2).startsWith('- ')) break;
        const c2 = findFlowColon(s2.slice(ind2));
        if (c2 === -1) break;
        const k2 = s2.slice(ind2, ind2 + c2).trim();
        const v2 = s2.slice(ind2 + c2 + 1).trim();
        if (v2 === '') {
          const nested = parseBlock(lines, i + 1, ind2);
          item[k2] = nested.value;
          i = nested.nextIdx;
        } else if (v2.startsWith('[') || v2.startsWith('{')) {
          item[k2] = parseFlow(v2);
          i++;
        } else {
          item[k2] = parseScalar(v2);
          i++;
        }
      }
      out.push(item);
      continue;
    }
    out.push(parseScalar(afterDash));
    i++;
  }
  return { value: out, nextIdx: i };
}

function parseBlockMap(lines, startIdx, indent) {
  const out = [];
  let i = startIdx;
  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (trimmed === '' || trimmed.startsWith('#')) { i++; continue; }
    const ind = indentOf(raw);
    if (ind < indent) break;
    if (ind > indent) {
      // Should have been consumed by nested parser.
      i++;
      continue;
    }
    const stripped = stripComment(raw);
    const line = stripped.slice(ind);
    const colon = findFlowColon(line);
    if (colon === -1) break;
    const key = line.slice(0, colon).trim();
    const rest = line.slice(colon + 1).trim();
    if (rest === '') {
      const nested = parseBlock(lines, i + 1, ind);
      out.push([key, nested.value]);
      i = nested.nextIdx;
    } else if (rest.startsWith('[') || rest.startsWith('{')) {
      out.push([key, parseFlow(rest)]);
      i++;
    } else {
      out.push([key, parseScalar(rest)]);
      i++;
    }
  }
  return { value: out, nextIdx: i };
}

export function parse(text) {
  const { yaml, body } = splitFrontmatter(text);
  if (yaml === '') return { fields: [], body };
  const lines = yaml.split('\n');
  const result = parseBlockMap(lines, 0, 0);
  return { fields: result.value, body };
}

function needsQuoting(s) {
  if (typeof s !== 'string') return false;
  if (s === '') return true;
  if (/^(true|false|null|~|yes|no|on|off)$/i.test(s)) return true;
  if (/^-?\d+(\.\d+)?$/.test(s)) return true;
  if (/^\s|\s$/.test(s)) return true;
  if (/[\n\r\t]/.test(s)) return true;
  if (/: /.test(s)) return true;
  if (/:$/.test(s)) return true;
  if (/^[!&*?|>%@`#]/.test(s)) return true;
  if (/^[\[\]{},]/.test(s)) return true;
  if (/[\[\]{},]/.test(s)) return true;
  return false;
}

function quoteString(s) {
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function emitScalar(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return String(v);
  if (needsQuoting(v)) return quoteString(v);
  return v;
}

function emitFlowValue(v) {
  if (Array.isArray(v)) {
    return '[' + v.map(emitFlowValue).join(', ') + ']';
  }
  if (v && typeof v === 'object') {
    const parts = [];
    for (const [k, val] of Object.entries(v)) {
      parts.push(`${k}: ${emitFlowValue(val)}`);
    }
    return '{' + parts.join(', ') + '}';
  }
  return emitScalar(v);
}

function emitValue(key, value, indent, out) {
  const pad = ' '.repeat(indent);
  if (Array.isArray(value)) {
    if (value.length === 0) {
      out.push(`${pad}${key}: []`);
      return;
    }
    const allScalar = value.every((x) => x === null || typeof x !== 'object');
    if (allScalar) {
      out.push(`${pad}${key}: ${emitFlowValue(value)}`);
      return;
    }
    out.push(`${pad}${key}:`);
    const dashIndent = indent + 2;
    const dashPad = ' '.repeat(dashIndent);
    const childIndent = dashIndent + 2;
    for (const item of value) {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const entries = Object.entries(item);
        if (entries.length === 0) {
          out.push(`${dashPad}- {}`);
          continue;
        }
        const [firstK, firstV] = entries[0];
        out.push(`${dashPad}- ${firstK}: ${emitScalarOrFlow(firstV)}`);
        for (let i = 1; i < entries.length; i++) {
          const [k, v] = entries[i];
          emitValue(k, v, childIndent, out);
        }
      } else {
        out.push(`${dashPad}- ${emitFlowValue(item)}`);
      }
    }
    return;
  }
  if (value && typeof value === 'object') {
    out.push(`${pad}${key}: ${emitFlowValue(value)}`);
    return;
  }
  out.push(`${pad}${key}: ${emitScalar(value)}`);
}

function emitScalarOrFlow(v) {
  if (Array.isArray(v) || (v && typeof v === 'object')) return emitFlowValue(v);
  return emitScalar(v);
}

export function stringify(fields, body) {
  const out = [];
  out.push(FENCE);
  for (const [key, value] of fields) {
    emitValue(key, value, 0, out);
  }
  out.push(FENCE);
  return out.join('\n') + '\n' + (body ?? '');
}

export function getField(fields, key) {
  for (const [k, v] of fields) {
    if (k === key) return v;
  }
  return undefined;
}

export function setField(fields, key, value) {
  for (let i = 0; i < fields.length; i++) {
    if (fields[i][0] === key) {
      fields[i] = [key, value];
      return fields;
    }
  }
  fields.push([key, value]);
  return fields;
}

export function deleteField(fields, key) {
  const idx = fields.findIndex(([k]) => k === key);
  if (idx !== -1) fields.splice(idx, 1);
  return fields;
}

export function patch(text, patches) {
  const { fields, body } = parse(text);
  for (const [key, value] of Object.entries(patches)) {
    if (value === undefined) {
      deleteField(fields, key);
    } else {
      setField(fields, key, value);
    }
  }
  return stringify(fields, body);
}
