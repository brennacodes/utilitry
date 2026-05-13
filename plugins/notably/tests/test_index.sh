#!/bin/bash
# Tests for index.json rebuild, atomic update, and archived flag.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
source "$SCRIPT_DIR/lib/harness.sh"

cd "$PLUGIN_ROOT"

with_temp_home

test_rebuild_scans_live_and_archive() {
  NOTABLY_HOME="$NOTABLY_HOME" node --input-type=module -e "
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bootstrap } from './lib/node/config.mjs';
import { rebuild, readIndex } from './lib/node/index.mjs';
import { notablyRoot } from './lib/node/paths.mjs';
bootstrap();
const root = notablyRoot();
mkdirSync(join(root, 'todos'), { recursive: true });
mkdirSync(join(root, 'archive', 'reminders'), { recursive: true });
writeFileSync(join(root, 'todos', '2026-05-11-a.md'), '---\nhandle: nt-aaaa\ntype: todo\n---\nA\n');
writeFileSync(join(root, 'archive', 'reminders', '2026-05-10-b.md'), '---\nhandle: nt-bbbb\ntype: reminder\n---\nB\n');
const idx = rebuild();
if (!idx['nt-aaaa'] || idx['nt-aaaa'].archived) process.exit(1);
if (!idx['nt-bbbb'] || !idx['nt-bbbb'].archived) process.exit(1);
if (idx['nt-aaaa'].path !== 'todos/2026-05-11-a.md') process.exit(1);
if (idx['nt-bbbb'].path !== 'archive/reminders/2026-05-10-b.md') process.exit(1);
"
}

test_rebuild_skips_malformed() {
  NOTABLY_HOME="$NOTABLY_HOME" node --input-type=module -e "
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bootstrap } from './lib/node/config.mjs';
import { rebuild } from './lib/node/index.mjs';
import { notablyRoot } from './lib/node/paths.mjs';
bootstrap();
const root = notablyRoot();
mkdirSync(join(root, 'notes'), { recursive: true });
writeFileSync(join(root, 'notes', 'good.md'), '---\nhandle: nt-good\ntype: note\n---\nok\n');
writeFileSync(join(root, 'notes', 'broken.md'), 'no frontmatter at all\n');
const idx = rebuild();
if (!idx['nt-good']) process.exit(1);
"
}

test_update_is_atomic() {
  NOTABLY_HOME="$NOTABLY_HOME" node --input-type=module -e "
import { bootstrap } from './lib/node/config.mjs';
import { update, readIndex } from './lib/node/index.mjs';
bootstrap();
update('nt-xxxx', { path: 'todos/x.md', archived: false });
update('nt-yyyy', { path: 'todos/y.md', archived: false });
const idx = readIndex();
if (!idx['nt-xxxx'] || !idx['nt-yyyy']) process.exit(1);
"
}

test_ensure_fresh_refetches_on_new_file() {
  NOTABLY_HOME="$NOTABLY_HOME" node --input-type=module -e "
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bootstrap } from './lib/node/config.mjs';
import { rebuild, readIndex } from './lib/node/index.mjs';
import { notablyRoot } from './lib/node/paths.mjs';
bootstrap();
const root = notablyRoot();
mkdirSync(join(root, 'todos'), { recursive: true });
writeFileSync(join(root, 'todos', 'first.md'), '---\nhandle: nt-aaaa\ntype: todo\n---\nA\n');
rebuild();
// Now add a new file directly (bypassing index update) - readIndex should rescan.
await new Promise(r => setTimeout(r, 50));
writeFileSync(join(root, 'todos', 'second.md'), '---\nhandle: nt-bbbb\ntype: todo\n---\nB\n');
const idx = readIndex();
if (!idx['nt-bbbb']) {
  process.stderr.write('expected stale-detection to find nt-bbbb: ' + JSON.stringify(idx) + '\n');
  process.exit(1);
}
"
}

echo "test_index.sh"
run_test "rebuild scans live and archive dirs" test_rebuild_scans_live_and_archive
run_test "rebuild skips malformed files" test_rebuild_skips_malformed
run_test "update is atomic" test_update_is_atomic
run_test "ensureFresh detects new files" test_ensure_fresh_refetches_on_new_file

report
