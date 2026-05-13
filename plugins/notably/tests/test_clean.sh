#!/bin/bash
# Tests for /notably:clean: bulk-delete done todos, list inactive reminders +
# stale notes, apply actions with teardown.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
source "$SCRIPT_DIR/lib/harness.sh"

cd "$PLUGIN_ROOT"

with_temp_home
export NOTABLY_SKIP_LAUNCHCTL=1
export NOTABLY_SKIP_SCHEDULE=1
export CLAUDE_PLUGIN_ROOT="$PLUGIN_ROOT"

cli() {
  node "$PLUGIN_ROOT/lib/node/cli.mjs" "$@"
}

set_field() {
  local handle="$1"; local key="$2"; local value="$3"
  node --input-type=module -e "
import { patchFields } from './lib/node/item.mjs';
patchFields('$handle', { $key: $value });
"
}

test_done_todo_bulk_delete_respects_age() {
  local h
  h=$(cli todo "Old done" | awk '{print $3}')
  set_field "$h" status "'done'"
  # Back-date created to 30 days ago.
  set_field "$h" created "'2020-01-01T00:00:00Z'"
  cli clean-scan --pass todos > /tmp/clean.out
  jq -e ".deleted_done_todos | index(\"$h\")" /tmp/clean.out > /dev/null || return 1
  if [[ -n "$(node --input-type=module -e "
import { resolve } from './lib/node/handle.mjs';
const r = resolve('$h');
if (r) console.log('found');
")" ]]; then
    return 1
  fi
}

test_recent_done_todo_not_deleted() {
  local h
  h=$(cli todo "Just done" | awk '{print $3}')
  set_field "$h" status "'done'"
  cli clean-scan --pass todos > /tmp/clean.out
  if jq -e ".deleted_done_todos | index(\"$h\")" /tmp/clean.out > /dev/null; then
    return 1
  fi
}

test_inactive_reminders_listed() {
  local h
  h=$(cli remind "Was a thing" --due 2026-01-01T09:00:00Z --fire-via sessionstart,os | awk '{print $3}')
  set_field "$h" status "'inactive'"
  cli clean-scan --pass reminders > /tmp/clean.out
  jq -e ".inactive_reminders[] | select(.handle == \"$h\")" /tmp/clean.out > /dev/null || return 1
}

test_clean_apply_archive_tears_down_fires() {
  local h
  h=$(cli remind "Archive me" --due 2026-01-01T09:00:00Z --fire-via os,schedule | awk '{print $3}')
  set_field "$h" status "'inactive'"
  [[ -f "$NOTABLY_HOME/launchd/$h.plist" ]] || return 1
  cli clean-apply "$h" archive > /dev/null
  if [[ -f "$NOTABLY_HOME/launchd/$h.plist" ]]; then return 1; fi
  if [[ -f "$NOTABLY_HOME/schedule-registry.json" ]]; then
    if [[ "$(jq -r ".\"$h\"" "$NOTABLY_HOME/schedule-registry.json")" != "null" ]]; then
      return 1
    fi
  fi
  # File should now be in archive.
  node --input-type=module -e "
import { readByHandle } from './lib/node/item.mjs';
const it = readByHandle('$h');
if (!it.archived) process.exit(1);
"
}

test_clean_apply_delete_removes_file() {
  local h
  h=$(cli remind "Delete me" --due 2026-01-01T09:00:00Z --fire-via os | awk '{print $3}')
  set_field "$h" status "'inactive'"
  cli clean-apply "$h" delete > /dev/null
  node --input-type=module -e "
import { resolve } from './lib/node/handle.mjs';
if (resolve('$h') !== null) process.exit(1);
"
}

test_stale_notes_listed() {
  local h
  h=$(cli note "Old note" | awk '{print $3}')
  set_field "$h" last_accessed "'2020-01-01T00:00:00Z'"
  cli clean-scan --pass notes > /tmp/clean.out
  jq -e ".stale_notes[] | select(.handle == \"$h\")" /tmp/clean.out > /dev/null || return 1
}

test_permanent_notes_excluded() {
  local h
  h=$(cli note "Forever" --permanent | awk '{print $3}')
  set_field "$h" last_accessed "'2020-01-01T00:00:00Z'"
  cli clean-scan --pass notes > /tmp/clean.out
  if jq -e ".stale_notes[] | select(.handle == \"$h\")" /tmp/clean.out > /dev/null; then
    return 1
  fi
}

test_mark_permanent_action() {
  local h
  h=$(cli note "Make permanent" | awk '{print $3}')
  set_field "$h" last_accessed "'2020-01-01T00:00:00Z'"
  cli clean-apply "$h" mark_permanent > /dev/null
  local perm
  perm=$(node --input-type=module -e "
import { readByHandle } from './lib/node/item.mjs';
import { getField } from './lib/node/frontmatter.mjs';
console.log(getField(readByHandle('$h').fields, 'permanent'));
")
  [[ "$perm" == "true" ]] || return 1
}

test_last_accessed_fallback_to_created() {
  local h
  h=$(cli note "No last_accessed" | awk '{print $3}')
  node --input-type=module -e "
import { readByHandle, writeFields } from './lib/node/item.mjs';
import { deleteField, setField } from './lib/node/frontmatter.mjs';
const item = readByHandle('$h');
deleteField(item.fields, 'last_accessed');
setField(item.fields, 'created', '2020-01-01T00:00:00Z');
writeFields('$h', item.fields, item.body);
"
  cli clean-scan --pass notes > /tmp/clean.out
  jq -e ".stale_notes[] | select(.handle == \"$h\")" /tmp/clean.out > /dev/null || return 1
}

echo "test_clean.sh"
run_test "done todo bulk-delete respects age threshold" test_done_todo_bulk_delete_respects_age
run_test "recently done todo is not deleted" test_recent_done_todo_not_deleted
run_test "inactive reminders are listed" test_inactive_reminders_listed
run_test "clean-apply archive tears down os and schedule" test_clean_apply_archive_tears_down_fires
run_test "clean-apply delete removes file and index entry" test_clean_apply_delete_removes_file
run_test "stale notes are listed" test_stale_notes_listed
run_test "permanent notes are excluded from staleness" test_permanent_notes_excluded
run_test "mark_permanent sets permanent true" test_mark_permanent_action
run_test "last_accessed falls back to created when absent" test_last_accessed_fallback_to_created

report
