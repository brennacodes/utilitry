#!/bin/bash
# Tests for lib/node/item.mjs: create, read, patch, archive, destroy.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
source "$SCRIPT_DIR/lib/harness.sh"

cd "$PLUGIN_ROOT"

with_temp_home

test_create_writes_file_and_updates_index() {
  NOTABLY_HOME="$NOTABLY_HOME" node --input-type=module -e "
import { create, readByHandle } from './lib/node/item.mjs';
import { resolve } from './lib/node/handle.mjs';
import { existsSync } from 'node:fs';
const { handle, path } = create({ type: 'todo', body: 'Buy milk', frontmatter: { priority: 'high', status: 'open', scope: ['personal'], tags: [] } });
if (!existsSync(path)) process.exit(1);
const entry = resolve(handle);
if (!entry || entry.archived) process.exit(1);
const item = readByHandle(handle);
if (item.body.trim() !== 'Buy milk') process.exit(1);
"
}

test_patch_fields_round_trips() {
  NOTABLY_HOME="$NOTABLY_HOME" node --input-type=module -e "
import { create, patchFields, readByHandle } from './lib/node/item.mjs';
import { getField } from './lib/node/frontmatter.mjs';
const { handle } = create({ type: 'todo', body: 'do thing', frontmatter: { priority: 'medium', status: 'open' } });
patchFields(handle, { status: 'done' });
const item = readByHandle(handle);
if (getField(item.fields, 'status') !== 'done') process.exit(1);
if (getField(item.fields, 'priority') !== 'medium') process.exit(1);
"
}

test_archive_moves_file_and_flips_index() {
  NOTABLY_HOME="$NOTABLY_HOME" node --input-type=module -e "
import { create, archive, readByHandle } from './lib/node/item.mjs';
import { existsSync } from 'node:fs';
const { handle, path } = create({ type: 'reminder', body: 'old', frontmatter: { status: 'inactive', due: '2026-01-01T00:00:00Z', fire_via: ['sessionstart'] } });
const archived = archive(handle);
if (!archived.archived) process.exit(1);
if (existsSync(path)) {
  process.stderr.write('original path still exists after archive\n');
  process.exit(1);
}
if (!existsSync(archived.path)) process.exit(1);
const item = readByHandle(handle);
if (!item || !item.archived) process.exit(1);
"
}

test_destroy_removes_file_and_index_entry() {
  NOTABLY_HOME="$NOTABLY_HOME" node --input-type=module -e "
import { create, destroy } from './lib/node/item.mjs';
import { resolve } from './lib/node/handle.mjs';
import { existsSync } from 'node:fs';
const { handle, path } = create({ type: 'note', body: 'transient', frontmatter: {} });
destroy(handle);
if (existsSync(path)) process.exit(1);
if (resolve(handle) !== null) process.exit(1);
"
}

test_append_to_array_under_lock() {
  NOTABLY_HOME="$NOTABLY_HOME" node --input-type=module -e "
import { create, appendToArray, readByHandle } from './lib/node/item.mjs';
import { getField } from './lib/node/frontmatter.mjs';
const { handle } = create({ type: 'reminder', body: 'r', frontmatter: { due: '2026-05-15T09:00:00Z', fire_via: ['os'], status: 'active' } });
appendToArray(handle, 'fired_history', { at: '2026-05-15T09:00:00Z', via: 'os' });
appendToArray(handle, 'fired_history', { at: '2026-05-16T09:00:00Z', via: 'os' });
const item = readByHandle(handle);
const history = getField(item.fields, 'fired_history');
if (!Array.isArray(history) || history.length !== 2) {
  process.stderr.write('expected 2 entries, got: ' + JSON.stringify(history) + '\n');
  process.exit(1);
}
"
}

echo "test_item.sh"
run_test "create writes file and updates index" test_create_writes_file_and_updates_index
run_test "patch fields round-trips" test_patch_fields_round_trips
run_test "archive moves file and flips index flag" test_archive_moves_file_and_flips_index
run_test "destroy removes file and index entry" test_destroy_removes_file_and_index_entry
run_test "append to array under lock" test_append_to_array_under_lock

report
