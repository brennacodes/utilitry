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

const indexRebuild = require('../scripts/lib/index-rebuild');

const INDEX_SCRIPT = path.resolve(__dirname, '..', 'scripts', 'rebuild-index.js');
const TAGS_SCRIPT = path.resolve(__dirname, '..', 'scripts', 'rebuild-tags.js');

function ensureHomeLayout(home) {
  fs.mkdirSync(path.join(home, 'records'), { recursive: true });
  fs.writeFileSync(path.join(home, 'index.json'), '{}\n');
  fs.writeFileSync(path.join(home, 'tags.json'), '{}\n');
}

function writeRecordFile(home, slug, content) {
  fs.writeFileSync(path.join(home, 'records', `${slug}.md`), content);
}

const ANCHORING = `---
name: anchoring on first solution
categories:
  - planning
  - review
tags:
  - bias
  - planning
applies_when:
  - starting a new task
user_intervention_required: true
---

# anchoring on first solution

## Behavior

Agent fixates on the first plausible solution and resists alternatives.
This second line should not appear in the excerpt.

It also includes a second paragraph that should be ignored.

## Signal

No alternatives are evaluated before implementation begins.

## Mitigation

List two alternatives before proposing an implementation.
`;

const PREMATURE = `---
name: premature abstraction
categories: [code]
tags: [code, abstraction]
applies_when: [adding a second caller]
user_intervention_required: false
---

# premature abstraction

## Behavior

Agent extracts shared helpers before two callers exist.

## Signal

A new helper appears with exactly one caller.

## Mitigation

Wait for at least two callers before extracting a helper.
`;

runSuite('rebuild-index', [
  {
    name: 'empty records produces empty index and tags',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        indexRebuild.rebuildAll(home);
        const idx = JSON.parse(fs.readFileSync(path.join(home, 'index.json'), 'utf8'));
        const tags = JSON.parse(fs.readFileSync(path.join(home, 'tags.json'), 'utf8'));
        assertEqual(idx, {});
        assertEqual(tags, {});
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'two records produce correct index entries with normalized behavior excerpt',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        writeRecordFile(home, 'anchoring-on-first-solution', ANCHORING);
        writeRecordFile(home, 'premature-abstraction', PREMATURE);
        indexRebuild.rebuildAll(home);
        const idx = JSON.parse(fs.readFileSync(path.join(home, 'index.json'), 'utf8'));
        const keys = Object.keys(idx);
        assertEqual(keys, ['anchoring-on-first-solution', 'premature-abstraction']);
        const anchor = idx['anchoring-on-first-solution'];
        assertEqual(anchor.name, 'anchoring on first solution');
        assertEqual(anchor.categories, ['planning', 'review']);
        assertEqual(anchor.tags, ['bias', 'planning']);
        assertEqual(anchor.applies_when, ['starting a new task']);
        assertEqual(anchor.user_intervention_required, true);
        assertEqual(
          anchor.behavior,
          'Agent fixates on the first plausible solution and resists alternatives. This second line should not appear in the excerpt.',
        );
        const prem = idx['premature-abstraction'];
        assertEqual(prem.categories, ['code']);
        assertEqual(prem.tags, ['code', 'abstraction']);
        assertEqual(prem.applies_when, ['adding a second caller']);
        assertEqual(prem.user_intervention_required, false);
        assertEqual(
          prem.behavior,
          'Agent extracts shared helpers before two callers exist.',
        );
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'tags counts are correct and sorted alphabetically',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        writeRecordFile(home, 'anchoring-on-first-solution', ANCHORING);
        writeRecordFile(home, 'premature-abstraction', PREMATURE);
        indexRebuild.rebuildAll(home);
        const tags = JSON.parse(fs.readFileSync(path.join(home, 'tags.json'), 'utf8'));
        assertEqual(tags, { abstraction: 1, bias: 1, code: 1, planning: 1 });
        const keys = Object.keys(tags);
        const sorted = [...keys].sort();
        assertEqual(keys, sorted);
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'rebuild-index CLI works with BLINDSPOTS_HOME',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        writeRecordFile(home, 'premature-abstraction', PREMATURE);
        const r = spawnSync('node', [INDEX_SCRIPT], {
          env: { ...process.env, BLINDSPOTS_HOME: home },
          encoding: 'utf8',
        });
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assertContains(r.stdout, 'index.json: rebuilt, 1 entries');
        const idx = JSON.parse(fs.readFileSync(path.join(home, 'index.json'), 'utf8'));
        assert(idx['premature-abstraction'], 'expected slug in index');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'isIndexStale returns true when records dir is newer than index',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        writeRecordFile(home, 'premature-abstraction', PREMATURE);
        const past = new Date(Date.now() - 60000);
        fs.utimesSync(path.join(home, 'index.json'), past, past);
        assert(indexRebuild.isIndexStale(home), 'expected stale');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'isIndexStale returns false when index is up to date',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        writeRecordFile(home, 'premature-abstraction', PREMATURE);
        indexRebuild.rebuildAll(home);
        assert(!indexRebuild.isIndexStale(home), 'expected fresh');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'ensureFreshIndex rebuilds when stale and returns true',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        writeRecordFile(home, 'premature-abstraction', PREMATURE);
        fs.writeFileSync(path.join(home, 'index.json'), '{}\n');
        const past = new Date(Date.now() - 60000);
        fs.utimesSync(path.join(home, 'index.json'), past, past);
        const rebuilt = indexRebuild.ensureFreshIndex(home);
        assertEqual(rebuilt, true);
        const idx = JSON.parse(fs.readFileSync(path.join(home, 'index.json'), 'utf8'));
        assert(idx['premature-abstraction'], 'expected slug after auto-rebuild');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'ensureFreshIndex is a no-op when fresh and returns false',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        writeRecordFile(home, 'premature-abstraction', PREMATURE);
        indexRebuild.rebuildAll(home);
        const before = fs.statSync(path.join(home, 'index.json')).mtimeMs;
        const rebuilt = indexRebuild.ensureFreshIndex(home);
        assertEqual(rebuilt, false);
        const after = fs.statSync(path.join(home, 'index.json')).mtimeMs;
        assertEqual(after, before);
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'rebuild-tags CLI works with BLINDSPOTS_HOME',
    fn() {
      const home = mkTmpHome();
      try {
        ensureHomeLayout(home);
        writeRecordFile(home, 'premature-abstraction', PREMATURE);
        const r = spawnSync('node', [TAGS_SCRIPT], {
          env: { ...process.env, BLINDSPOTS_HOME: home },
          encoding: 'utf8',
        });
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        assertContains(r.stdout, 'tags.json: rebuilt, 2 tags');
        const tags = JSON.parse(fs.readFileSync(path.join(home, 'tags.json'), 'utf8'));
        assertEqual(tags, { abstraction: 1, code: 1 });
      } finally {
        cleanup(home);
      }
    },
  },
]);
