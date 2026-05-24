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
const record = require('../scripts/lib/record');

const HOOK = path.resolve(__dirname, '..', 'hooks', 'rebuild-on-record-write.js');

function runHook(home, payload) {
  return spawnSync('node', [HOOK], {
    env: { ...process.env, BLINDSPOTS_HOME: home },
    encoding: 'utf8',
    input: typeof payload === 'string' ? payload : JSON.stringify(payload),
  });
}

function ensureLayout(home) {
  fs.mkdirSync(path.join(home, 'records'), { recursive: true });
  fs.writeFileSync(path.join(home, 'index.json'), '{}\n');
  fs.writeFileSync(path.join(home, 'tags.json'), '{}\n');
}

function writeFixtureRecord(home, slug, name) {
  const fields = {
    name,
    categories: ['code'],
    tags: ['fixture'],
    applies_when: ['some context'],
    user_intervention_required: false,
  };
  const sections = {
    Behavior: 'Agent does the thing when the context matches.',
    Signal: 'The thing appears in the output.',
    Mitigation: 'Do the other thing instead.',
  };
  return record.writeRecord(slug, fields, sections, home, { overwrite: true });
}

runSuite('hooks', [
  {
    name: 'path outside records dir is a no-op',
    fn() {
      const home = mkTmpHome();
      try {
        ensureLayout(home);
        const indexBefore = fs.readFileSync(path.join(home, 'index.json'), 'utf8');
        const payload = {
          tool_input: { file_path: path.join(home, 'somewhere-else.md') },
        };
        const r = runHook(home, payload);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        const indexAfter = fs.readFileSync(path.join(home, 'index.json'), 'utf8');
        assertEqual(indexAfter, indexBefore);
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'non-markdown file inside records dir is a no-op',
    fn() {
      const home = mkTmpHome();
      try {
        ensureLayout(home);
        const indexBefore = fs.readFileSync(path.join(home, 'index.json'), 'utf8');
        const payload = {
          tool_input: { file_path: path.join(home, 'records', 'notes.txt') },
        };
        const r = runHook(home, payload);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        const indexAfter = fs.readFileSync(path.join(home, 'index.json'), 'utf8');
        assertEqual(indexAfter, indexBefore);
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'markdown record path triggers rebuildAll',
    fn() {
      const home = mkTmpHome();
      try {
        ensureLayout(home);
        const file = writeFixtureRecord(home, 'fixture-record', 'fixture record');
        fs.writeFileSync(path.join(home, 'index.json'), '{}\n');
        fs.writeFileSync(path.join(home, 'tags.json'), '{}\n');
        const payload = {
          tool_input: { file_path: file },
        };
        const r = runHook(home, payload);
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
        const idx = JSON.parse(fs.readFileSync(path.join(home, 'index.json'), 'utf8'));
        assert(idx['fixture-record'], 'expected fixture-record to be indexed after hook');
        assertEqual(idx['fixture-record'].user_intervention_required, false);
        const tags = JSON.parse(fs.readFileSync(path.join(home, 'tags.json'), 'utf8'));
        assertEqual(tags.fixture, 1);
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'malformed JSON on stdin does not crash',
    fn() {
      const home = mkTmpHome();
      try {
        ensureLayout(home);
        const r = runHook(home, '{not valid json');
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'empty stdin does not crash',
    fn() {
      const home = mkTmpHome();
      try {
        ensureLayout(home);
        const r = runHook(home, '');
        assertEqual(r.status, 0, `stderr=${r.stderr}`);
      } finally {
        cleanup(home);
      }
    },
  },
]);
