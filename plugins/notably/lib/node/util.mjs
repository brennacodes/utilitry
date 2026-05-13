import { randomBytes } from 'node:crypto';
import { openSync, closeSync, unlinkSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';

const ULID_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const HANDLE_ALPHABET = '0123456789abcdefghijklmnopqrstuv';

function encodeBase32(bytes, alphabet, totalChars) {
  let bits = 0n;
  for (const b of bytes) bits = (bits << 8n) | BigInt(b);
  const out = [];
  for (let i = 0; i < totalChars; i++) {
    const idx = Number(bits & 31n);
    out.unshift(alphabet[idx]);
    bits >>= 5n;
  }
  return out.join('');
}

export function ulid() {
  const ms = Date.now();
  const tsBytes = Buffer.alloc(6);
  let v = BigInt(ms);
  for (let i = 5; i >= 0; i--) {
    tsBytes[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  const tsStr = encodeBase32(tsBytes, ULID_ALPHABET, 10);
  const randBytes = randomBytes(10);
  const randStr = encodeBase32(randBytes, ULID_ALPHABET, 16);
  return tsStr + randStr;
}

export function handleSuffix(width = 4) {
  const bytes = randomBytes(Math.ceil((width * 5) / 8) + 1);
  let bits = 0n;
  for (const b of bytes) bits = (bits << 8n) | BigInt(b);
  const out = [];
  for (let i = 0; i < width; i++) {
    out.unshift(HANDLE_ALPHABET[Number(bits & 31n)]);
    bits >>= 5n;
  }
  return out.join('');
}

export function slugify(text) {
  const trimmed = text.trim().toLowerCase();
  const words = trimmed
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 0)
    .slice(0, 6);
  const slug = words.join('-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return slug || 'untitled';
}

export function nowISO() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function todayDateStr() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDateInput(s) {
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:?\d{2})?$/.test(s)) {
    const d = new Date(s);
    if (isNaN(d.getTime())) return null;
    return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const d = new Date(s + 'T00:00:00Z');
    if (isNaN(d.getTime())) return null;
    return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
  }
  const d = new Date(s);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function compareISO(a, b) {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a < b ? -1 : a > b ? 1 : 0;
}

export function advanceISO(iso, recurrence) {
  const d = new Date(iso);
  switch (recurrence) {
    case 'daily':
      d.setUTCDate(d.getUTCDate() + 1);
      break;
    case 'weekly':
      d.setUTCDate(d.getUTCDate() + 7);
      break;
    case 'weekdays': {
      let next = new Date(d);
      do {
        next.setUTCDate(next.getUTCDate() + 1);
      } while (next.getUTCDay() === 0 || next.getUTCDay() === 6);
      return next.toISOString().replace(/\.\d{3}Z$/, 'Z');
    }
    case 'monthly':
      d.setUTCMonth(d.getUTCMonth() + 1);
      break;
    default:
      return iso;
  }
  return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export class FileLock {
  constructor(target, { timeoutMs = 5000, intervalMs = 25 } = {}) {
    this.target = target;
    this.lockPath = target + '.lock';
    this.timeoutMs = timeoutMs;
    this.intervalMs = intervalMs;
    this.held = false;
  }
  acquire() {
    const deadline = Date.now() + this.timeoutMs;
    mkdirSync(dirname(this.lockPath), { recursive: true });
    while (Date.now() < deadline) {
      try {
        const fd = openSync(this.lockPath, 'wx');
        closeSync(fd);
        this.held = true;
        return;
      } catch (err) {
        if (err.code !== 'EEXIST') throw err;
        sleepSync(this.intervalMs);
      }
    }
    throw new Error(`could not acquire lock on ${this.target} within ${this.timeoutMs}ms`);
  }
  release() {
    if (!this.held) return;
    try { unlinkSync(this.lockPath); } catch (err) {
      if (err.code !== 'ENOENT') throw err;
    }
    this.held = false;
  }
  withLock(fn) {
    this.acquire();
    try {
      return fn();
    } finally {
      this.release();
    }
  }
}

export function ensureDir(path) {
  if (!existsSync(path)) mkdirSync(path, { recursive: true });
}

function sleepSync(ms) {
  const sab = new SharedArrayBuffer(4);
  const arr = new Int32Array(sab);
  Atomics.wait(arr, 0, 0, ms);
}
