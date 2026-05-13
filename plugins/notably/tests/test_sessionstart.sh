#!/bin/bash
# Tests for SessionStart surfacing across the scenarios listed in the plan.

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

reset_home() {
  rm -rf "$NOTABLY_HOME"
  mkdir -p "$NOTABLY_HOME"
}

test_no_items_empty_output() {
  reset_home
  local out
  out=$(cli surface)
  [[ -z "$out" ]]
}

test_only_active_due_reminder_surfaces() {
  reset_home
  local out h
  out=$(cli remind "Call vet" --due 2026-01-01T09:00:00Z --priority high --fire-via sessionstart)
  h=$(echo "$out" | awk '/^Created reminder/ {print $3}')
  out=$(cli surface)
  echo "$out" | grep -q "notably-surface" || return 1
  echo "$out" | grep -q "handle: $h" || return 1
  echo "$out" | grep -q "Call vet" || return 1
  echo "$out" | grep -q "todos: \[\]" || return 1
}

test_future_due_reminder_not_surfaced() {
  reset_home
  cli remind "Far future" --due 2099-01-01T09:00:00Z --fire-via sessionstart > /dev/null
  local out
  out=$(cli surface)
  [[ -z "$out" ]]
}

test_inactive_reminder_not_surfaced() {
  reset_home
  local out h
  out=$(cli remind "Was active" --due 2026-01-01T09:00:00Z --fire-via sessionstart)
  h=$(echo "$out" | awk '/^Created reminder/ {print $3}')
  node --input-type=module -e "
import { patchFields } from './lib/node/item.mjs';
patchFields('$h', { status: 'inactive' });
"
  out=$(cli surface)
  [[ -z "$out" ]]
}

test_blocked_todo_ordered_after_unblocked() {
  reset_home
  local h1 h2 out
  h1=$(cli todo "Blocker" --priority high | awk '{print $3}')
  h2=$(cli todo "Blocked task" --priority urgent --blocked-by "$h1" | awk '{print $3}')
  out=$(cli surface)
  # The unblocked but lower-priority "Blocker" should appear before the
  # blocked but higher-priority "Blocked task" because blocked items sort
  # to the bottom regardless of priority.
  local line1 line2
  line1=$(echo "$out" | grep -n "handle: " | head -1 | cut -d: -f1)
  line2=$(echo "$out" | grep -n "handle: " | tail -1 | cut -d: -f1)
  echo "$out" | sed -n "${line1}p" | grep -q "$h1" || return 1
  echo "$out" | sed -n "${line2}p" | grep -q "$h2" || return 1
}

test_snoozed_waking_rearms_and_surfaces() {
  reset_home
  local h out
  h=$(cli remind "Wakey" --due 2026-01-01T09:00:00Z --fire-via sessionstart | awk '{print $3}')
  node --input-type=module -e "
import { patchFields } from './lib/node/item.mjs';
patchFields('$h', { status: 'snoozed', wake_at: '2020-01-01T00:00:00Z' });
"
  out=$(cli surface)
  echo "$out" | grep -q "$h" || return 1
  local status wake
  status=$(node --input-type=module -e "
import { readByHandle } from './lib/node/item.mjs';
import { getField } from './lib/node/frontmatter.mjs';
console.log(getField(readByHandle('$h').fields, 'status'));
")
  [[ "$status" == "active" ]] || return 1
  wake=$(node --input-type=module -e "
import { readByHandle } from './lib/node/item.mjs';
import { getField } from './lib/node/frontmatter.mjs';
console.log(getField(readByHandle('$h').fields, 'wake_at') ?? 'undefined');
")
  [[ "$wake" == "undefined" ]] || return 1
}

test_cooldown_suppresses_resurfacing() {
  reset_home
  local h out
  h=$(cli remind "Repeated" --due 2026-01-01T09:00:00Z --fire-via sessionstart | awk '{print $3}')
  node --input-type=module -e "
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { configPath } from './lib/node/paths.mjs';
const orig = readFileSync(configPath(), 'utf8');
writeFileSync(configPath(), orig.replace('cooldown_minutes: 0', 'cooldown_minutes: 60'));
"
  cli surface > /dev/null
  out=$(cli surface)
  [[ -z "$out" ]]
}

test_recurring_advance_through_missed_occurrences() {
  reset_home
  local h
  h=$(cli remind "Daily" --due 2026-01-01T09:00:00Z --fire-via sessionstart --recurrence daily | awk '{print $3}')
  cli surface > /dev/null
  local history due
  history=$(node --input-type=module -e "
import { readByHandle } from './lib/node/item.mjs';
import { getField } from './lib/node/frontmatter.mjs';
const h = getField(readByHandle('$h').fields, 'fired_history') ?? [];
const missed = h.filter(e => e.via === 'missed');
console.log(missed.length);
")
  [[ "$history" -ge "1" ]] || return 1
  due=$(node --input-type=module -e "
import { readByHandle } from './lib/node/item.mjs';
import { getField } from './lib/node/frontmatter.mjs';
console.log(getField(readByHandle('$h').fields, 'due'));
")
  local now_year due_year
  now_year=$(date -u +%Y)
  due_year=${due:0:4}
  if [[ "$due_year" -lt "$now_year" ]]; then
    echo "due did not advance past now: $due (now=$now_year)" >&2
    return 1
  fi
}

test_silent_scope_suppresses() {
  reset_home
  cli remind "Quiet" --due 2026-01-01T09:00:00Z --fire-via sessionstart --scope archive > /dev/null
  node --input-type=module -e "
import { writeFileSync, readFileSync } from 'node:fs';
import { configPath } from './lib/node/paths.mjs';
const orig = readFileSync(configPath(), 'utf8');
writeFileSync(configPath(), orig.replace('silent_scopes: []', 'silent_scopes: [archive]'));
"
  local out
  out=$(cli surface)
  [[ -z "$out" ]]
}

test_priority_floor_excludes_low() {
  reset_home
  cli todo "Low priority" --priority low > /dev/null
  cli todo "High priority" --priority high > /dev/null
  node --input-type=module -e "
import { writeFileSync, readFileSync } from 'node:fs';
import { configPath } from './lib/node/paths.mjs';
const orig = readFileSync(configPath(), 'utf8');
writeFileSync(configPath(), orig.replace('todo_priority_floor: none', 'todo_priority_floor: medium'));
"
  local out
  out=$(cli surface)
  echo "$out" | grep -q "High priority" || return 1
  if echo "$out" | grep -q "Low priority"; then
    return 1
  fi
}

echo "test_sessionstart.sh"
run_test "no items emits no output" test_no_items_empty_output
run_test "only active due reminder surfaces" test_only_active_due_reminder_surfaces
run_test "future-due reminder is skipped" test_future_due_reminder_not_surfaced
run_test "inactive reminder is skipped" test_inactive_reminder_not_surfaced
run_test "blocked todo ordered after unblocked" test_blocked_todo_ordered_after_unblocked
run_test "snoozed waking re-arms and surfaces" test_snoozed_waking_rearms_and_surfaces
run_test "cooldown suppresses resurfacing" test_cooldown_suppresses_resurfacing
run_test "recurring advance writes missed entries" test_recurring_advance_through_missed_occurrences
run_test "silent scope suppresses surfacing" test_silent_scope_suppresses
run_test "priority floor excludes lower" test_priority_floor_excludes_low

report
