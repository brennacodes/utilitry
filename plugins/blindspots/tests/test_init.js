#!/usr/bin/env node
'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { runSuite, assert, assertEqual, assertContains, mkTmpHome, cleanup } = require('./_helpers');

const SCRIPT = path.resolve(__dirname, '..', 'skills', 'init', 'scripts', 'init-blindspots.js');

function runInit(home) {
  return spawnSync('node', [SCRIPT], {
    env: { ...process.env, BLINDSPOTS_HOME: home },
    encoding: 'utf8',
  });
}

runSuite('init', [
  {
    name: 'creates expected layout from empty dir',
    fn() {
      const home = mkTmpHome();
      try {
        const r = runInit(home);
        assertEqual(r.status, 0, `exit=0, stderr=${r.stderr}`);
        assertContains(r.stdout, `blindspots store ready at ${home}`);
        assert(fs.existsSync(path.join(home, 'records')), 'records dir exists');
        assert(!fs.existsSync(path.join(home, 'README.md')), 'README.md must not be created');
        assert(fs.existsSync(path.join(home, '.gitignore')), '.gitignore exists');
        assert(fs.existsSync(path.join(home, 'index.json')), 'index.json exists');
        assert(fs.existsSync(path.join(home, 'tags.json')), 'tags.json exists');
        assert(fs.existsSync(path.join(home, '.git')), '.git exists');
        const idx = JSON.parse(fs.readFileSync(path.join(home, 'index.json'), 'utf8'));
        assertEqual(typeof idx, 'object');
        assertEqual(Object.keys(idx).length, 0);
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'idempotent on re-run',
    fn() {
      const home = mkTmpHome();
      try {
        runInit(home);
        const r = runInit(home);
        assertEqual(r.status, 0);
        assertContains(r.stdout, 'file exists');
        assertContains(r.stdout, 'git repo exists');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'does not clobber existing index, or tags',
    fn() {
      const home = mkTmpHome();
      try {
        runInit(home);
        const idx = path.join(home, 'index.json');
        const tags = path.join(home, 'tags.json');
        fs.writeFileSync(idx, '{"a":1}\n');
        fs.writeFileSync(tags, '{"x":1}\n');
        const r = runInit(home);
        assertEqual(r.status, 0);
        assertEqual(fs.readFileSync(idx, 'utf8'), '{"a":1}\n');
        assertEqual(fs.readFileSync(tags, 'utf8'), '{"x":1}\n');
      } finally {
        cleanup(home);
      }
    },
  },
  {
    name: 'fails if root exists as a file',
    fn() {
      const home = path.join(os.tmpdir(), `blindspots-init-file-${process.pid}-${Date.now()}`);
      fs.writeFileSync(home, 'not a dir');
      try {
        const r = runInit(home);
        assertEqual(r.status, 1);
        assertContains(r.stderr, 'expected directory');
      } finally {
        try { fs.unlinkSync(home); } catch (_) { /* noop */ }
      }
    },
  },
]);
