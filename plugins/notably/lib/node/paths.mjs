import { homedir } from 'node:os';
import { join } from 'node:path';

export function notablyRoot() {
  return process.env.NOTABLY_HOME || join(homedir(), '.notably');
}

export function dirFor(kind, { archived = false } = {}) {
  const root = notablyRoot();
  if (archived) return join(root, 'archive', kind);
  return join(root, kind);
}

export const SUBDIRS = ['todos', 'reminders', 'notes'];
export const ALL_DIRS = [
  'todos', 'reminders', 'notes',
  'archive/todos', 'archive/reminders', 'archive/notes',
  'launchd', 'log',
];

export function indexPath() {
  return join(notablyRoot(), 'index.json');
}

export function configPath() {
  return join(notablyRoot(), 'config.yaml');
}

export function firedLogPath() {
  return join(notablyRoot(), 'log', 'fired.log');
}

export function launchdDir() {
  return join(notablyRoot(), 'launchd');
}

export function userLaunchAgentsDir() {
  return process.env.NOTABLY_USER_LAUNCH_AGENTS_DIR
    || join(homedir(), 'Library', 'LaunchAgents');
}
