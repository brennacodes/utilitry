#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');

function libDir() {
  return path.join(__dirname, '..', '..', '..', 'scripts', 'lib');
}

const { logSecurity } = require(path.join(libDir(), 'io'));

function main() {
  const args = process.argv.slice(2);
  const scriptDir = __dirname;
  const skillDir = args[1] ? path.resolve(args[1]) : path.resolve(scriptDir, '..');
  const testPlan = args[0] ? path.resolve(args[0]) : path.join(skillDir, 'test-plan.json');
  const report = path.join(skillDir, 'last-report.json');

  let resolver = process.env.PERMITCRAB_RESOLVER || path.join(os.homedir(), '.permitcrab', 'resolve-permissions.js');
  if (!isExecutable(resolver)) {
    const pluginRoot = path.resolve(skillDir, '..', '..');
    const candidate = path.join(pluginRoot, 'scripts', 'resolve-permissions.js');
    if (isExecutable(candidate)) resolver = candidate;
  }

  if (!isExecutable(resolver)) {
    process.stderr.write('setup-test: resolver not found or not executable: ' + resolver + '\n');
    process.exit(2);
  }

  if (!fs.existsSync(testPlan)) {
    process.stderr.write('setup-test: test plan not found: ' + testPlan + '\n');
    process.exit(2);
  }

  let plan;
  try {
    plan = JSON.parse(fs.readFileSync(testPlan, 'utf8'));
  } catch (err) {
    process.stderr.write('setup-test: failed to parse test plan: ' + (err && err.message ? err.message : String(err)) + '\n');
    process.exit(2);
  }

  const cases = Array.isArray(plan.cases) ? plan.cases : [];
  if (cases.length === 0) {
    process.stderr.write('setup-test: test plan contains no cases\n');
    process.exit(2);
  }

  let passed = 0;
  let failed = 0;
  let untestable = 0;
  const reportCases = [];

  for (let i = 0; i < cases.length; i++) {
    const c = cases[i];
    const id = (typeof c.id === 'string' && c.id) ? c.id : ('case-' + i);
    const tool = c.tool;
    const expected = c.expected;
    const input = c.input;

    if (expected === 'untestable') {
      const reason = (typeof c.reason === 'string' && c.reason) ? c.reason : 'no literal anchor in pattern';
      process.stdout.write('case ' + id + ': tool=' + tool + ' expected=untestable reason="' + reason + '" -> WARN\n');
      untestable += 1;
      reportCases.push({ id, tool, expected: 'untestable', observed: 'skipped', outcome: 'warn', reason });
      continue;
    }

    const request = JSON.stringify({ tool_name: tool, tool_input: input });
    const r = spawnSync(resolver, ['auto', skillDir], { input: request, encoding: 'utf8' });
    const out = r.stdout || '';

    let observed;
    if (!out) {
      observed = 'passthrough';
    } else {
      let parsed;
      try { parsed = JSON.parse(out); } catch (_err) { parsed = null; }
      const behavior = parsed && parsed.hookSpecificOutput && parsed.hookSpecificOutput.decision && parsed.hookSpecificOutput.decision.behavior;
      if (behavior === 'allow') observed = 'approve';
      else if (behavior === 'deny') observed = 'deny';
      else if (behavior) observed = 'unknown:' + behavior;
      else observed = 'malformed-resolver-output';
    }

    let outcome;
    let result;
    if (observed === expected) {
      outcome = 'pass';
      result = 'PASS';
      passed += 1;
    } else {
      outcome = 'fail';
      result = 'FAIL';
      failed += 1;
    }
    process.stdout.write('case ' + id + ': tool=' + tool + ' expected=' + expected + ' observed=' + observed + ' -> ' + result + '\n');
    reportCases.push({ id, tool, expected, observed, outcome });
  }

  process.stdout.write('\n');
  process.stdout.write('setup-test: ' + passed + ' passed, ' + failed + ' failed, ' + untestable + ' untestable\n');

  fs.writeFileSync(report, JSON.stringify({ passed, failed, untestable, cases: reportCases }));

  if (failed > 0) process.exit(1);
  process.exit(0);
}

function isExecutable(p) {
  try {
    fs.accessSync(p, fs.constants.X_OK);
    return true;
  } catch (_err) {
    return false;
  }
}

try {
  main();
} catch (err) {
  try { logSecurity('ERROR ' + (process.argv[1] || 'run-test-plan.js') + ': ' + (err && (err.stack || err.message) || String(err))); } catch (_e) {}
  process.exit(0);
}
