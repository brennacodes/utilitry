#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

function libDir() {
  // Resolve lib relative to the plugin tree, since this script is not installed to ~/.permitcrab/
  return path.join(__dirname, '..', '..', '..', 'scripts', 'lib');
}

const yaml = require(path.join(libDir(), 'js-yaml'));
const { logSecurity } = require(path.join(libDir(), 'io'));

function main() {
  const args = process.argv.slice(2);
  if (args.length < 1) {
    process.stderr.write('usage: validate-frontmatter.js <path/to/SKILL.md>\n');
    process.exit(2);
  }
  const file = args[0];
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    process.stderr.write('validate-frontmatter: file not found: ' + file + '\n');
    process.exit(2);
  }

  const text = fs.readFileSync(file, 'utf8');

  if (!text.startsWith('---\n') && !text.startsWith('---\r\n')) {
    process.stderr.write('validate-frontmatter: ' + file + ": no opening '---' on line 1\n");
    process.exit(1);
  }

  const nl = text.indexOf('\n');
  const rest = nl === -1 ? '' : text.slice(nl + 1);
  const closeIdx = rest.indexOf('\n---');

  let frontmatter;
  if (closeIdx === -1) {
    if (!rest.startsWith('---')) {
      process.stderr.write('validate-frontmatter: ' + file + ": frontmatter is not terminated by '---'\n");
      process.exit(1);
    }
    frontmatter = '';
  } else {
    frontmatter = rest.slice(0, closeIdx);
  }

  try {
    yaml.load(frontmatter, { schema: yaml.FAILSAFE_SCHEMA });
  } catch (err) {
    process.stderr.write('validate-frontmatter: ' + file + ': YAML parse error\n');
    process.stderr.write((err && err.message ? err.message : String(err)) + '\n');
    process.exit(1);
  }

  process.stdout.write('validate-frontmatter: ' + file + ': ok\n');
}

try {
  main();
} catch (err) {
  try { logSecurity('ERROR ' + (process.argv[1] || 'validate-frontmatter.js') + ': ' + (err && (err.stack || err.message) || String(err))); } catch (_e) {}
  process.exit(0);
}
