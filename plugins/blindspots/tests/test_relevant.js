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
const fixtures = require('./fixtures/_make');

const SCRIPT = path.resolve(
  __dirname,
  '..',
  'skills',
  'relevant',
  'scripts',
  'relevant-blindspots.js',
);

function run(home, args) {
  return spawnSync('node', [SCRIPT, ...args], {
    env: { ...process.env, BLINDSPOTS_HOME: home },
    encoding: 'utf8',
  });
}

function parseStdoutSlugs(stdout) {
  const slugs = [];
  const re = /^=== (.+) ===$/gm;
  let m;
  while ((m = re.exec(stdout)) !== null) slugs.push(m[1]);
  return slugs;
}

runSuite('relevant', [
  {
    name: 'no --keyword exits 1 with a clear message',
    fn() {
      const home = mkTmpHome();
      try {
        fixtures.seed(home);
        const r = run(home, []);
        assertEqual(r.status, 1, `expected exit 1, stderr=${r.stderr}`);
        assertContains(r.stderr, '--keyword');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'empty store with keywords exits 0 with no matching blindspots',
    fn() {
      const home = mkTmpHome();
      try {
        fs.mkdirSync(path.join(home, 'records'), { recursive: true });
        fs.writeFileSync(path.join(home, 'index.json'), '{}\n');
        const r = run(home, ['--keyword', 'code']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assertContains(r.stdout, 'no matching blindspots');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--keyword matches a tag exactly',
    fn() {
      const home = mkTmpHome();
      try {
        fixtures.seed(home);
        const r = run(home, ['--keyword', 'dry']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        const slugs = parseStdoutSlugs(r.stdout);
        assertEqual(slugs, ['anchoring-on-first-solution']);
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--keyword matches a category exactly',
    fn() {
      const home = mkTmpHome();
      try {
        fixtures.seed(home);
        const r = run(home, ['--keyword', 'communication']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        const slugs = parseStdoutSlugs(r.stdout);
        assertEqual(slugs, ['phantom-validation']);
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'multiple --keyword flags compose as union (any-match)',
    fn() {
      const home = mkTmpHome();
      try {
        fixtures.seed(home);
        const r = run(home, ['--keyword', 'dry', '--keyword', 'communication']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        const slugs = parseStdoutSlugs(r.stdout);
        assertEqual(slugs, ['anchoring-on-first-solution', 'phantom-validation']);
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'keyword that matches both tag and category still returns the record once',
    fn() {
      const home = mkTmpHome();
      try {
        fixtures.seed(home);
        const r = run(home, ['--keyword', 'code']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        const slugs = parseStdoutSlugs(r.stdout);
        assertEqual(slugs, ['anchoring-on-first-solution', 'premature-abstraction']);
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'keyword matching is case-insensitive',
    fn() {
      const home = mkTmpHome();
      try {
        fixtures.seed(home);
        const r = run(home, ['--keyword', 'DRY']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        const slugs = parseStdoutSlugs(r.stdout);
        assertEqual(slugs, ['anchoring-on-first-solution']);
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'zero matches exits 0 with no matching blindspots',
    fn() {
      const home = mkTmpHome();
      try {
        fixtures.seed(home);
        const r = run(home, ['--keyword', 'no-such-tag-or-category']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assertContains(r.stdout, 'no matching blindspots');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'output is full record body per match, in slug order',
    fn() {
      const home = mkTmpHome();
      try {
        fixtures.seed(home);
        const r = run(home, ['--keyword', 'code']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        const slugs = parseStdoutSlugs(r.stdout);
        const sorted = [...slugs].sort();
        assertEqual(slugs, sorted);
        for (const slug of slugs) {
          const onDisk = fs.readFileSync(path.join(home, 'records', `${slug}.md`), 'utf8');
          assertContains(r.stdout, `=== ${slug} ===\n`);
          assertContains(r.stdout, onDisk);
        }
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'whitespace-only --keyword is treated as missing',
    fn() {
      const home = mkTmpHome();
      try {
        fixtures.seed(home);
        const r = run(home, ['--keyword', '   ']);
        assertEqual(r.status, 1, `expected exit 1, stderr=${r.stderr}`);
        assertContains(r.stderr, '--keyword');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'partial-substring keyword does not match',
    fn() {
      const home = mkTmpHome();
      try {
        fixtures.seed(home);
        const r = run(home, ['--keyword', 'cod']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assert(
          r.stdout.includes('no matching blindspots'),
          `partial substring must not match; got ${r.stdout}`,
        );
      } finally {
        cleanup(home);
      }
    },
  },
]);
