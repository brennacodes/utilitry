#!/bin/bash
# Tests for lib/node/config.mjs first-run bootstrap and defaults.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
source "$SCRIPT_DIR/lib/harness.sh"

cd "$PLUGIN_ROOT"

test_bootstrap_creates_dirs() {
  local tmp; tmp="$(mktemp -d)"
  NOTABLY_HOME="$tmp/.notably" node --input-type=module -e "
import { bootstrap } from './lib/node/config.mjs';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { notablyRoot } from './lib/node/paths.mjs';
bootstrap();
for (const d of ['todos','reminders','notes','archive/todos','archive/reminders','archive/notes','launchd','log']) {
  if (!existsSync(join(notablyRoot(), d))) {
    process.stderr.write('missing dir: ' + d + '\n');
    process.exit(1);
  }
}
if (!existsSync(join(notablyRoot(), 'config.yaml'))) process.exit(1);
"
  rm -rf "$tmp"
}

test_bootstrap_idempotent() {
  local tmp; tmp="$(mktemp -d)"
  NOTABLY_HOME="$tmp/.notably" node --input-type=module -e "
import { bootstrap } from './lib/node/config.mjs';
import { existsSync, writeFileSync, readFileSync } from 'node:fs';
import { configPath } from './lib/node/paths.mjs';
bootstrap();
const original = readFileSync(configPath(), 'utf8');
writeFileSync(configPath(), original + 'agent_auto_update: always\n');
bootstrap();
const after = readFileSync(configPath(), 'utf8');
if (!after.includes('agent_auto_update: always')) {
  process.stderr.write('bootstrap overwrote user changes\n');
  process.exit(1);
}
"
  rm -rf "$tmp"
}

test_defaults_round_trip() {
  local tmp; tmp="$(mktemp -d)"
  NOTABLY_HOME="$tmp/.notably" node --input-type=module -e "
import { bootstrap, readConfig } from './lib/node/config.mjs';
bootstrap();
const c = readConfig();
if (c.agent_auto_update !== 'ask') process.exit(1);
if (c.sessionstart.show_todos !== true) process.exit(1);
if (c.clean.done_todo_age_days !== 7) process.exit(1);
if (c.defaults.priority !== 'medium') process.exit(1);
if (c.fire_via_defaults.reminder[0] !== 'sessionstart') process.exit(1);
"
  rm -rf "$tmp"
}

echo "test_config.sh"
run_test "bootstrap creates all dirs and config" test_bootstrap_creates_dirs
run_test "bootstrap is idempotent" test_bootstrap_idempotent
run_test "config defaults round-trip correctly" test_defaults_round_trip

report
