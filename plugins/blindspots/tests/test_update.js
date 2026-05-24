#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { runSuite, assert, assertEqual, assertContains, mkTmpHome, cleanup } = require('./_helpers');
const { seed } = require('./fixtures/_make');
const record = require('../scripts/lib/record');
const paths = require('../scripts/lib/paths');

const SCRIPT = path.resolve(__dirname, '..', 'skills', 'update', 'scripts', 'update-blindspot.js');

function runUpdate(home, args) {
  return spawnSync('node', [SCRIPT, ...(args || [])], {
    env: { ...process.env, BLINDSPOTS_HOME: home },
    encoding: 'utf8',
  });
}

function readIndex(home) {
  return JSON.parse(fs.readFileSync(paths.indexPath(home), 'utf8'));
}

runSuite('update', [
  {
    name: 'missing slug prints record not found and exits 1',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runUpdate(home, ['--slug', 'no-such-slug', '--name', 'Anything']);
        assertEqual(r.status, 1, `expected exit 1; stdout=${r.stdout} stderr=${r.stderr}`);
        assertContains(r.stderr, 'record not found: no-such-slug');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--name updates name, rewrites H1, and updates index',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runUpdate(home, ['--slug', 'anchoring-on-first-solution', '--name', 'New Anchoring Name']);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assertContains(r.stdout, 'anchoring-on-first-solution updated');
        assertContains(r.stdout, 'name');
        const filePath = paths.recordPath('anchoring-on-first-solution', home);
        const text = fs.readFileSync(filePath, 'utf8');
        assertContains(text, 'name: New Anchoring Name');
        assertContains(text, '# New Anchoring Name');
        const idx = readIndex(home);
        assertEqual(idx['anchoring-on-first-solution'].name, 'New Anchoring Name');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--behavior rewrites Behavior but preserves Signal and Mitigation',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runUpdate(home, [
          '--slug', 'premature-abstraction',
          '--behavior', 'New behavior text for premature abstraction.',
        ]);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        const rec = record.readRecord('premature-abstraction', home);
        const sections = record.parseBody(rec.body);
        assertEqual(sections.Behavior.trim(), 'New behavior text for premature abstraction.');
        assertContains(sections.Signal, 'generalized helper');
        assertContains(sections.Mitigation, 'three concrete uses');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--add-tag merges without duplicating an existing tag',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const before = record.readRecord('anchoring-on-first-solution', home).fields.tags;
        assert(before.includes('refactor'), 'fixture should already contain refactor tag');
        const r = runUpdate(home, [
          '--slug', 'anchoring-on-first-solution',
          '--add-tag', 'refactor',
          '--add-tag', 'new-tag',
        ]);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        const after = record.readRecord('anchoring-on-first-solution', home).fields.tags;
        const refactorCount = after.filter((t) => t === 'refactor').length;
        assertEqual(refactorCount, 1, 'refactor should appear exactly once');
        assert(after.includes('new-tag'), 'new-tag should be present');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--remove-tag removes and absent tags are no-ops',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runUpdate(home, [
          '--slug', 'anchoring-on-first-solution',
          '--remove-tag', 'dry',
          '--remove-tag', 'does-not-exist',
        ]);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        const after = record.readRecord('anchoring-on-first-solution', home).fields.tags;
        if (after.includes('dry')) throw new Error('dry should have been removed');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--set-categories validates against the closed set',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runUpdate(home, [
          '--slug', 'anchoring-on-first-solution',
          '--set-categories', 'code,not-a-category',
        ]);
        assertEqual(r.status, 1, `expected exit 1; stdout=${r.stdout} stderr=${r.stderr}`);
        assertContains(r.stderr, 'invalid categories');
        const after = record.readRecord('anchoring-on-first-solution', home).fields.categories;
        assert(after.includes('code'), 'original categories should be preserved on failure');
        assert(after.includes('planning'), 'original categories should be preserved on failure');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--set-categories "" leaves categories empty and exits 1',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runUpdate(home, [
          '--slug', 'anchoring-on-first-solution',
          '--set-categories', '',
        ]);
        assertEqual(r.status, 1, `expected exit 1; stdout=${r.stdout} stderr=${r.stderr}`);
        assertContains(r.stderr, 'categories must not be empty');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--add-category validates against closed set',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runUpdate(home, [
          '--slug', 'phantom-validation',
          '--add-category', 'bogus',
        ]);
        assertEqual(r.status, 1, `expected exit 1; stdout=${r.stdout} stderr=${r.stderr}`);
        assertContains(r.stderr, 'invalid categories');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--set-applies-when uses semicolon separator and replaces list',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runUpdate(home, [
          '--slug', 'phantom-validation',
          '--set-applies-when', 'a, b; c d; e',
        ]);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        const after = record.readRecord('phantom-validation', home).fields.applies_when;
        assertEqual(after, ['a, b', 'c d', 'e']);
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--user-intervention-required flips the value and updates index',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const before = record.readRecord('anchoring-on-first-solution', home).fields.user_intervention_required;
        assertEqual(before, false);
        const r = runUpdate(home, [
          '--slug', 'anchoring-on-first-solution',
          '--user-intervention-required', 'true',
        ]);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assertContains(r.stdout, 'user_intervention_required');
        const after = record.readRecord('anchoring-on-first-solution', home).fields.user_intervention_required;
        assertEqual(after, true);
        const idx = readIndex(home);
        assertEqual(idx['anchoring-on-first-solution'].user_intervention_required, true);
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: '--user-intervention-required rejects non-boolean values',
    fn() {
      const home = mkTmpHome();
      try {
        seed(home);
        const r = runUpdate(home, [
          '--slug', 'anchoring-on-first-solution',
          '--user-intervention-required', 'maybe',
        ]);
        assertEqual(r.status, 1, `expected exit 1, stderr=${r.stderr}`);
        assertContains(r.stderr, 'user-intervention-required');
      } finally {
        cleanup(home);
      }
    },
  },
]);
