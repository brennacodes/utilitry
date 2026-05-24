#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { runSuite, assert, assertEqual, assertContains, mkTmpHome, cleanup } = require('./_helpers');
const { seed } = require('./fixtures/_make');
const paths = require('../scripts/lib/paths');

const SCRIPT = path.resolve(__dirname, '..', 'skills', 'list', 'scripts', 'list-blindspots.js');

function runList(home, args) {
  return spawnSync('node', [SCRIPT, ...(args || [])], {
    env: { ...process.env, BLINDSPOTS_HOME: home },
    encoding: 'utf8',
  });
}

function initEmptyHome(home) {
  fs.mkdirSync(paths.recordsDir(home), { recursive: true });
  fs.writeFileSync(paths.indexPath(home), '{}\n');
  fs.writeFileSync(paths.tagsPath(home), '{}\n');
}

runSuite('list', [
  {
    name: 'empty index prints no blindspots recorded',
    fn() {
      const home = mkTmpHome();
      try {
        initEmptyHome(home);
        const r = runList(home);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assertEqual(r.stdout.trim(), 'no blindspots recorded');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'missing index prints no blindspots recorded',
    fn() {
      const home = mkTmpHome();
      try {
        const r = runList(home);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assertEqual(r.stdout.trim(), 'no blindspots recorded');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'seeded fixtures list alphabetically by slug',
    fn() {
      const home = mkTmpHome();
      try {
        const slugs = seed(home);
        const r = runList(home);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        const lines = r.stdout.split('\n').filter((l) => l.length > 0);
        const header = lines[0];
        assertContains(header, 'slug');
        assertContains(header, 'name');
        assertContains(header, 'categories');
        assertContains(header, 'tags');
        assertContains(header, 'user_intervention_required');
        const dataLines = lines.slice(1);
        assertEqual(dataLines.length, slugs.length);
        const sorted = [...slugs].sort();
        for (let i = 0; i < sorted.length; i++) {
          assertContains(dataLines[i], sorted[i]);
        }
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'user_intervention_required column reflects fixture values',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runList(home);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        const lines = r.stdout.split('\n').filter((l) => l.length > 0);
        const dataLines = lines.slice(1);
        const phantomLine = dataLines.find((l) => l.startsWith('phantom-validation'));
        const anchorLine = dataLines.find((l) => l.startsWith('anchoring-on-first-solution'));
        assert(phantomLine && phantomLine.trim().endsWith('true'), `phantom-validation row should end with true: ${phantomLine}`);
        assert(anchorLine && anchorLine.trim().endsWith('false'), `anchoring row should end with false: ${anchorLine}`);
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--category code filters to category matches',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runList(home, ['--category', 'code']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assertContains(r.stdout, 'anchoring-on-first-solution');
        assertContains(r.stdout, 'premature-abstraction');
        if (r.stdout.includes('phantom-validation')) {
          throw new Error(`expected phantom-validation excluded, got: ${r.stdout}`);
        }
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'multiple --tag flags require AND',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runList(home, ['--tag', 'refactor', '--tag', 'dry']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assertContains(r.stdout, 'anchoring-on-first-solution');
        if (r.stdout.includes('premature-abstraction')) {
          throw new Error('expected premature-abstraction excluded; only anchoring has both tags');
        }
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'category and tag filters combine',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runList(home, ['--category', 'code', '--tag', 'design']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assertContains(r.stdout, 'premature-abstraction');
        if (r.stdout.includes('anchoring-on-first-solution')) {
          throw new Error('expected anchoring excluded by tag filter');
        }
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'zero-match filter prints no matches',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runList(home, ['--category', 'debugging']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assertEqual(r.stdout.trim(), 'no matches');
      } finally {
        cleanup(home);
      }
    },
  },
]);
