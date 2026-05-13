#!/bin/bash
# Tests for the capture commands (todo, remind, note) via the CLI.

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

test_todo_creates_open_item() {
  local out handle file
  out=$(cli todo "Buy milk" --priority high --scope personal --tag errand)
  handle=$(echo "$out" | awk '/^Created todo/ {print $3}')
  [[ "$handle" =~ ^nt-[0-9a-v]{4}$ ]] || return 1
  file="$NOTABLY_HOME/$(node --input-type=module -e "
import { resolve } from './lib/node/handle.mjs';
console.log(resolve('$handle').path);
")"
  grep -q "type: todo" "$file" || return 1
  grep -q "status: open" "$file" || return 1
  grep -q "priority: high" "$file" || return 1
  grep -q "scope: \[personal\]" "$file" || return 1
  grep -q "tags: \[errand\]" "$file" || return 1
  grep -q "Buy milk" "$file" || return 1
}

test_todo_validates_blocked_by() {
  if cli todo "Block test" --blocked-by nt-zzzz 2>/dev/null; then
    return 1
  fi
}

test_todo_validates_priority() {
  if cli todo "Bad" --priority extreme 2>/dev/null; then
    return 1
  fi
}

test_todo_applies_config_defaults() {
  cli todo "default scope test" > /dev/null
  local last
  last=$(ls -t "$NOTABLY_HOME/todos"/*.md | head -1)
  grep -q "priority: medium" "$last" || return 1
  grep -q "scope: \[\]" "$last" || return 1
}

test_remind_requires_due() {
  if cli remind "No due" 2>/dev/null; then
    return 1
  fi
}

test_remind_creates_active_with_due_and_fire_via() {
  local out handle file
  out=$(cli remind "Standup" --due 2026-05-15T09:00:00Z --fire-via sessionstart,os --recurrence daily)
  handle=$(echo "$out" | awk '/^Created reminder/ {print $3}')
  file="$NOTABLY_HOME/$(node --input-type=module -e "
import { resolve } from './lib/node/handle.mjs';
console.log(resolve('$handle').path);
")"
  grep -q "type: reminder" "$file" || return 1
  grep -q "status: active" "$file" || return 1
  grep -q "due: 2026-05-15T09:00:00Z" "$file" || return 1
  grep -q "fire_via: \[sessionstart, os\]" "$file" || return 1
  grep -q "recurrence: daily" "$file" || return 1
  # os fire-via should have written a plist.
  [[ -f "$NOTABLY_HOME/launchd/$handle.plist" ]] || return 1
}

test_remind_validates_fire_via() {
  if cli remind "Bad" --due 2026-05-15T09:00:00Z --fire-via email 2>/dev/null; then
    return 1
  fi
}

test_remind_validates_recurrence() {
  if cli remind "Bad" --due 2026-05-15T09:00:00Z --recurrence hourly 2>/dev/null; then
    return 1
  fi
}

test_note_creates_with_last_accessed() {
  local out handle file
  out=$(cli note "Spec" --tag spec --permanent)
  handle=$(echo "$out" | awk '/^Created note/ {print $3}')
  file="$NOTABLY_HOME/$(node --input-type=module -e "
import { resolve } from './lib/node/handle.mjs';
console.log(resolve('$handle').path);
")"
  grep -q "type: note" "$file" || return 1
  grep -q "permanent: true" "$file" || return 1
  grep -q "last_accessed:" "$file" || return 1
}

test_collisions_chooses_unique_filename() {
  cli todo "Same body" > /dev/null
  cli todo "Same body" > /dev/null
  local count
  count=$(ls "$NOTABLY_HOME"/todos/*same-body*.md | wc -l | tr -d ' ')
  [[ "$count" -ge "2" ]]
}

echo "test_capture.sh"
run_test "todo creates open item with frontmatter" test_todo_creates_open_item
run_test "todo validates --blocked-by handle" test_todo_validates_blocked_by
run_test "todo validates --priority" test_todo_validates_priority
run_test "todo applies config defaults" test_todo_applies_config_defaults
run_test "remind requires --due" test_remind_requires_due
run_test "remind creates active with due/fire_via" test_remind_creates_active_with_due_and_fire_via
run_test "remind validates --fire-via values" test_remind_validates_fire_via
run_test "remind validates --recurrence values" test_remind_validates_recurrence
run_test "note creates with last_accessed and permanent flag" test_note_creates_with_last_accessed
run_test "filename collisions get suffix" test_collisions_chooses_unique_filename

report
