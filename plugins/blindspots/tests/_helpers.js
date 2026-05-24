'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

function mkTmpHome(prefix) {
  const base = prefix || 'blindspots-test';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `${base}-`));
  return dir;
}

function cleanup(dir) {
  if (!dir) return;
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (_) {
    /* noop */
  }
}

class AssertionError extends Error {}

function assert(cond, msg) {
  if (!cond) throw new AssertionError(msg || 'assertion failed');
}

function assertEqual(actual, expected, msg) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    throw new AssertionError(
      `${msg ? msg + ': ' : ''}expected ${e}, got ${a}`,
    );
  }
}

function assertContains(haystack, needle, msg) {
  if (typeof haystack !== 'string' || !haystack.includes(needle)) {
    throw new AssertionError(
      `${msg ? msg + ': ' : ''}expected to contain ${JSON.stringify(needle)}; got ${JSON.stringify(haystack)}`,
    );
  }
}

function assertMatches(haystack, regex, msg) {
  if (typeof haystack !== 'string' || !regex.test(haystack)) {
    throw new AssertionError(
      `${msg ? msg + ': ' : ''}expected to match ${regex}; got ${JSON.stringify(haystack)}`,
    );
  }
}

function assertThrows(fn, regex, msg) {
  let caught = null;
  try { fn(); } catch (e) { caught = e; }
  if (!caught) throw new AssertionError(`${msg ? msg + ': ' : ''}expected to throw`);
  if (regex && !regex.test(caught.message)) {
    throw new AssertionError(
      `${msg ? msg + ': ' : ''}error did not match ${regex}; got "${caught.message}"`,
    );
  }
  return caught;
}

function runSuite(name, cases) {
  let pass = 0;
  let fail = 0;
  const failures = [];
  for (const c of cases) {
    try {
      c.fn();
      pass++;
      process.stdout.write(`  ok   ${name} > ${c.name}\n`);
    } catch (err) {
      fail++;
      failures.push({ name: c.name, err });
      process.stdout.write(`  FAIL ${name} > ${c.name}\n    ${err.stack || err.message}\n`);
    }
  }
  process.stdout.write(`\n${name}: ${pass} passed, ${fail} failed\n`);
  if (fail > 0) process.exit(1);
}

module.exports = {
  mkTmpHome,
  cleanup,
  assert,
  assertEqual,
  assertContains,
  assertMatches,
  assertThrows,
  runSuite,
  AssertionError,
};
