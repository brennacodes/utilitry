#!/usr/bin/env node
'use strict';

const path = require('path');
const { spawnSync } = require('child_process');
const { runSuite, assertEqual, assertContains, mkTmpHome, cleanup } = require('./_helpers');
const { seed } = require('./fixtures/_make');

const SCRIPT = path.resolve(__dirname, '..', 'skills', 'search', 'scripts', 'search-blindspots.js');

function runSearch(home, args, extraEnv) {
  return spawnSync('node', [SCRIPT, ...(args || [])], {
    env: { ...process.env, BLINDSPOTS_HOME: home, BLINDSPOTS_NO_RG: '1', ...(extraEnv || {}) },
    encoding: 'utf8',
  });
}

runSuite('search', [
  {
    name: 'no flags prints usage error and exits 1',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runSearch(home, []);
        assertEqual(r.status, 1, `expected 1, stdout=${r.stdout} stderr=${r.stderr}`);
        assertContains(r.stderr, 'search requires at least one of');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--all lists everything',
    fn() {
      const home = mkTmpHome();
      try {
        const slugs = seed(home);
        const r = runSearch(home, ['--all']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        for (const s of slugs) {
          assertContains(r.stdout, s);
        }
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--category and --tag AND-compose',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runSearch(home, ['--category', 'code', '--tag', 'dry']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assertContains(r.stdout, 'anchoring-on-first-solution');
        if (r.stdout.includes('premature-abstraction')) {
          throw new Error('premature-abstraction lacks the dry tag and should be excluded');
        }
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--applies-when matches substring case-insensitively',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runSearch(home, ['--applies-when', 'DUPLICATED']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assertContains(r.stdout, 'premature-abstraction');
        if (r.stdout.includes('anchoring-on-first-solution')) {
          throw new Error('anchoring has no duplicated trigger; should be excluded');
        }
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--text finds substring in body via built-in scan',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runSearch(home, ['--text', 'abstraction layer']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assertContains(r.stdout, 'premature-abstraction');
        if (r.stdout.includes('anchoring-on-first-solution')) {
          throw new Error('anchoring body should not match abstraction layer text');
        }
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--text combines with structured filters to narrow',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runSearch(home, ['--category', 'code', '--text', 'agent']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assertContains(r.stdout, 'anchoring-on-first-solution');
        assertContains(r.stdout, 'premature-abstraction');
        if (r.stdout.includes('phantom-validation')) {
          throw new Error('phantom-validation is not in code category');
        }
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'zero matches prints no matches and exits 0',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runSearch(home, ['--text', 'this string definitely does not exist anywhere xyz123']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assertEqual(r.stdout.trim(), 'no matches');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'output includes behavior excerpt and absolute file path',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runSearch(home, ['--category', 'review']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assertContains(r.stdout, 'phantom-validation');
        assertContains(r.stdout, '  -  ');
        assertContains(r.stdout, `${home}/records/phantom-validation.md`);
      } finally {
        cleanup(home);
      }
    },
  },
]);
