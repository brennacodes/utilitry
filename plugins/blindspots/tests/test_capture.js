#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const {
  runSuite,
  assert,
  assertEqual,
  assertContains,
  mkTmpHome,
  cleanup,
} = require('./_helpers');
const {
  readTemplate,
  readTemplateFixture,
} = require('./fixtures/_make');

const SCRIPT = path.resolve(
  __dirname,
  '..',
  'skills',
  'capture',
  'scripts',
  'capture-blindspot.js',
);

function runCapture(home, args) {
  return spawnSync('node', [SCRIPT, ...args], {
    env: { ...process.env, BLINDSPOTS_HOME: home },
    encoding: 'utf8',
  });
}

function ensureHomeLayout(home) {
  fs.mkdirSync(path.join(home, 'records'), { recursive: true });
  fs.writeFileSync(path.join(home, 'index.json'), '{}\n');
  fs.writeFileSync(path.join(home, 'tags.json'), '{}\n');
}

const VALID_ARGS = [
  '--name', 'anchoring on first solution',
  '--behavior', 'Agent fixates on the first plausible solution and resists alternatives.',
  '--signal', 'No alternatives are evaluated before implementation begins.',
  '--mitigation', 'List two alternatives before proposing an implementation.',
  '--category', 'planning',
  '--category', 'review',
  '--tag', 'bias',
  '--tag', 'planning',
  '--applies-when', 'starting a new task',
  '--user-intervention-required', 'false',
];

runSuite('capture', [
  {
    name: 'happy path writes record, index, and tags',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        const r = runCapture(home, VALID_ARGS);
        assertEqual(r.status, 0, `exit=0, stderr=${r.stderr}, stdout=${r.stdout}`);
        assertContains(r.stdout, 'slug: anchoring-on-first-solution');
        const recordFile = path.join(home, 'records', 'anchoring-on-first-solution.md');
        assert(fs.existsSync(recordFile), 'record file written');
        const text = fs.readFileSync(recordFile, 'utf8');
        assertContains(text, 'name: anchoring on first solution');
        assertContains(text, '## Behavior');
        assertContains(text, '## Signal');
        assertContains(text, '## Mitigation');
        const idx = JSON.parse(fs.readFileSync(path.join(home, 'index.json'), 'utf8'));
        const entry = idx['anchoring-on-first-solution'];
        assert(entry, 'index has slug entry');
        assertEqual(entry.name, 'anchoring on first solution');
        assertEqual(entry.categories, ['planning', 'review']);
        assertEqual(entry.tags, ['bias', 'planning']);
        assertEqual(entry.applies_when, ['starting a new task']);
        assertContains(
          entry.behavior,
          'Agent fixates on the first plausible solution',
        );
        const tags = JSON.parse(fs.readFileSync(path.join(home, 'tags.json'), 'utf8'));
        assertEqual(tags, { bias: 1, planning: 1 });
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'missing name fails with field name in stderr',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        const args = VALID_ARGS.filter((_, i, arr) => {
          if (arr[i - 1] === '--name') return false;
          return arr[i] !== '--name';
        });
        const r = runCapture(home, args);
        assertEqual(r.status, 1, `expected exit 1, stderr=${r.stderr}`);
        assertContains(r.stderr, 'name');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'missing categories fails',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        const args = [];
        for (let i = 0; i < VALID_ARGS.length; i++) {
          if (VALID_ARGS[i] === '--category') { i++; continue; }
          args.push(VALID_ARGS[i]);
        }
        const r = runCapture(home, args);
        assertEqual(r.status, 1);
        assertContains(r.stderr, 'category');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'invalid category fails',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        const args = [];
        for (let i = 0; i < VALID_ARGS.length; i++) {
          if (VALID_ARGS[i] === '--category') {
            args.push('--category', 'nonsense');
            i++;
            continue;
          }
          args.push(VALID_ARGS[i]);
        }
        const r = runCapture(home, args);
        assertEqual(r.status, 1);
        assertContains(r.stderr, 'invalid category');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'missing behavior fails',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        const args = [];
        for (let i = 0; i < VALID_ARGS.length; i++) {
          if (VALID_ARGS[i] === '--behavior') { i++; continue; }
          args.push(VALID_ARGS[i]);
        }
        const r = runCapture(home, args);
        assertEqual(r.status, 1);
        assertContains(r.stderr, 'behavior');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'missing signal fails',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        const args = [];
        for (let i = 0; i < VALID_ARGS.length; i++) {
          if (VALID_ARGS[i] === '--signal') { i++; continue; }
          args.push(VALID_ARGS[i]);
        }
        const r = runCapture(home, args);
        assertEqual(r.status, 1);
        assertContains(r.stderr, 'signal');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'missing mitigation fails',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        const args = [];
        for (let i = 0; i < VALID_ARGS.length; i++) {
          if (VALID_ARGS[i] === '--mitigation') { i++; continue; }
          args.push(VALID_ARGS[i]);
        }
        const r = runCapture(home, args);
        assertEqual(r.status, 1);
        assertContains(r.stderr, 'mitigation');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'refuses to overwrite existing slug without --force',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        const first = runCapture(home, VALID_ARGS);
        assertEqual(first.status, 0, `first capture should succeed, stderr=${first.stderr}`);
        const second = runCapture(home, VALID_ARGS);
        assertEqual(second.status, 1);
        assertContains(second.stderr, 'already exists');
        assertContains(second.stderr, '--force');
        assertContains(second.stderr, 'update skill');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'succeeds with --force on existing slug',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        const first = runCapture(home, VALID_ARGS);
        assertEqual(first.status, 0);
        const args = [...VALID_ARGS, '--force'];
        const second = runCapture(home, args);
        assertEqual(second.status, 0, `expected exit 0 with --force, stderr=${second.stderr}`);
        assertContains(second.stdout, 'slug: anchoring-on-first-solution');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'imperative name rejected before write',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        const args = [...VALID_ARGS];
        for (let i = 0; i < args.length; i++) {
          if (args[i] === '--name') {
            args[i + 1] = "don't anchor";
            break;
          }
        }
        const r = runCapture(home, args);
        assertEqual(r.status, 1, `expected rejection, stderr=${r.stderr}`);
        assertContains(r.stderr, 'imperative');
        assert(
          !fs.existsSync(path.join(home, 'records', 'dont-anchor.md')),
          'record must not be written when name is imperative',
        );
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'imperative behavior rejected before write',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        const args = [...VALID_ARGS];
        for (let i = 0; i < args.length; i++) {
          if (args[i] === '--behavior') {
            args[i + 1] = "Don't rewrite working code when asked to add a feature.";
            break;
          }
        }
        const r = runCapture(home, args);
        assertEqual(r.status, 1, `expected rejection, stderr=${r.stderr}`);
        assertContains(r.stderr.toLowerCase(), 'imperative');
        assert(
          !fs.existsSync(path.join(home, 'records', 'anchoring-on-first-solution.md')),
          'record must not be written when behavior is imperative',
        );
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'missing --user-intervention-required fails',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        const args = [];
        for (let i = 0; i < VALID_ARGS.length; i++) {
          if (VALID_ARGS[i] === '--user-intervention-required') { i++; continue; }
          args.push(VALID_ARGS[i]);
        }
        const r = runCapture(home, args);
        assertEqual(r.status, 1, `expected exit 1; stderr=${r.stderr}`);
        assertContains(r.stderr, 'user-intervention-required');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--user-intervention-required true is persisted',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        const args = [...VALID_ARGS];
        for (let i = 0; i < args.length; i++) {
          if (args[i] === '--user-intervention-required') {
            args[i + 1] = 'true';
            break;
          }
        }
        const r = runCapture(home, args);
        assertEqual(r.status, 0, `expected success, stderr=${r.stderr}`);
        const text = fs.readFileSync(
          path.join(home, 'records', 'anchoring-on-first-solution.md'),
          'utf8',
        );
        assertContains(text, 'user_intervention_required: true');
        const idx = JSON.parse(fs.readFileSync(path.join(home, 'index.json'), 'utf8'));
        assertEqual(idx['anchoring-on-first-solution'].user_intervention_required, true);
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'invalid --user-intervention-required value fails',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        const args = [...VALID_ARGS];
        for (let i = 0; i < args.length; i++) {
          if (args[i] === '--user-intervention-required') {
            args[i + 1] = 'maybe';
            break;
          }
        }
        const r = runCapture(home, args);
        assertEqual(r.status, 1, `expected exit 1; stderr=${r.stderr}`);
        assertContains(r.stderr, 'user-intervention-required');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'slug derived from name with punctuation',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        const args = [...VALID_ARGS];
        for (let i = 0; i < args.length; i++) {
          if (args[i] === '--name') {
            args[i + 1] = 'Premature Abstraction!';
            break;
          }
        }
        const r = runCapture(home, args);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        const file = path.join(home, 'records', 'premature-abstraction.md');
        assert(fs.existsSync(file), `expected ${file} to exist`);
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'fixture template matches the canonical skill template',
    fn() {
      assertEqual(readTemplateFixture(), readTemplate());
    },
  },
  {
    name: 'canonical template contains every required placeholder',
    fn() {
      const tpl = readTemplate();
      for (const ph of [
        '<NAME>',
        '<CATEGORY>',
        '<TAG>',
        '<APPLIES_WHEN>',
        '<USER_INTERVENTION_REQUIRED>',
        '<BEHAVIOR>',
        '<SIGNAL>',
        '<MITIGATION>',
      ]) {
        assertContains(tpl, ph);
      }
    },
  },
]);
