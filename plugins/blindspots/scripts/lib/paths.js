'use strict';

const os = require('os');
const path = require('path');

function home() {
  if (process.env.BLINDSPOTS_HOME) return process.env.BLINDSPOTS_HOME;
  return path.join(os.homedir(), '.blindspots');
}

function recordsDir(root) {
  return path.join(root || home(), 'records');
}

function indexPath(root) {
  return path.join(root || home(), 'index.json');
}

function tagsPath(root) {
  return path.join(root || home(), 'tags.json');
}

function gitignorePath(root) {
  return path.join(root || home(), '.gitignore');
}

function recordPath(slug, root) {
  return path.join(recordsDir(root), `${slug}.md`);
}

module.exports = {
  home,
  recordsDir,
  indexPath,
  tagsPath,
  gitignorePath,
  recordPath,
};
