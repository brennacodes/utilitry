#!/usr/bin/env node
'use strict';

const paths = require('./lib/paths');
const indexRebuild = require('./lib/index-rebuild');

function main() {
  const root = paths.home();
  const result = indexRebuild.rebuildIndex(root);
  process.stdout.write(`index.json: rebuilt, ${result.count} entries\n`);
}

try {
  main();
} catch (e) {
  process.stderr.write(`error: ${e.message}\n`);
  process.exit(1);
}
