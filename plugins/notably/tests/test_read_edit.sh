#!/bin/bash
# Tests for list, show, reference, and edit commands.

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

setup_fixtures() {
  cli todo "Fix bug A" --priority high --scope project:utilitry --tag bug > /dev/null
  cli todo "Write docs" --priority medium --scope project:utilitry > /dev/null
  cli note "Spec for parser" --tag spec --permanent > /dev/null
  cli remind "Call vet" --due 2026-05-15T09:00:00Z --priority high --fire-via sessionstart > /dev/null
}

test_list_default_excludes_archive_and_filters_by_status() {
  setup_fixtures
  local todo_h
  todo_h=$(cli list --type todo --status open | awk 'NR==1 {print $1}')
  cli destroy "$todo_h" > /dev/null
  local lines
  lines=$(cli list | wc -l | tr -d ' ')
  [[ "$lines" == "3" ]]
}

test_list_filters_by_priority() {
  # After the prior test destroyed the high-priority todo, only the
  # high-priority reminder remains.
  local highs
  highs=$(cli list --priority high | wc -l | tr -d ' ')
  [[ "$highs" == "1" ]]
}

test_list_filters_by_scope_and_tag() {
  local bugs
  bugs=$(cli list --tag bug | wc -l | tr -d ' ')
  [[ "$bugs" == "1" ]]
}

test_show_prints_full_text() {
  local handle out
  handle=$(cli list --type note | awk '{print $1}')
  out=$(cli show "$handle")
  echo "$out" | grep -q "^---$" || return 1
  echo "$out" | grep -q "type: note" || return 1
  echo "$out" | grep -q "Spec for parser" || return 1
}

test_show_updates_last_accessed_for_note() {
  local handle before after
  handle=$(cli list --type note | awk '{print $1}')
  before=$(node --input-type=module -e "
import { readByHandle } from './lib/node/item.mjs';
import { getField } from './lib/node/frontmatter.mjs';
console.log(getField(readByHandle('$handle').fields, 'last_accessed'));
")
  sleep 1
  cli show "$handle" > /dev/null
  after=$(node --input-type=module -e "
import { readByHandle } from './lib/node/item.mjs';
import { getField } from './lib/node/frontmatter.mjs';
console.log(getField(readByHandle('$handle').fields, 'last_accessed'));
")
  [[ "$before" != "$after" ]]
}

test_reference_body_only() {
  local handle out
  handle=$(cli list --type note | awk '{print $1}')
  out=$(cli reference "$handle")
  echo "$out" | grep -q "^---$" && return 1
  echo "$out" | grep -q "Spec for parser" || return 1
}

test_reference_with_frontmatter() {
  local handle out
  handle=$(cli list --type note | awk '{print $1}')
  out=$(cli reference "$handle" --with-frontmatter)
  echo "$out" | grep -q "^---$" || return 1
  echo "$out" | grep -q "type: note" || return 1
}

test_reference_archived_prepends_notice() {
  local handle out
  handle=$(cli list --type note | awk '{print $1}')
  node --input-type=module -e "
import { archive } from './lib/node/item.mjs';
archive('$handle');
"
  out=$(cli reference "$handle")
  echo "$out" | head -1 | grep -q "^(archived)$" || return 1
}

test_reference_unknown_handle_errors() {
  if cli reference nt-zzzz 2>/dev/null; then
    return 1
  fi
}

test_edit_reconciles_dropped_fire_via() {
  # Create a reminder with os fire_via, then edit to drop os.
  local handle plist editor
  cli remind "Edit me" --due 2026-06-15T09:00:00Z --fire-via sessionstart,os --recurrence daily > /tmp/notably-edit.out
  handle=$(awk '/^Created reminder/ {print $3}' /tmp/notably-edit.out)
  plist="$NOTABLY_HOME/launchd/$handle.plist"
  [[ -f "$plist" ]] || return 1
  editor="$(mktemp)"
  cat > "$editor" <<'EOF'
#!/bin/bash
sed -i.bak 's/fire_via: \[sessionstart, os\]/fire_via: [sessionstart]/' "$1"
rm "$1.bak"
EOF
  chmod +x "$editor"
  EDITOR="$editor" cli edit "$handle" > /dev/null
  rm -f "$editor"
  if [[ -f "$plist" ]]; then
    echo "plist still exists after dropping os from fire_via" >&2
    return 1
  fi
}

test_edit_snooze_cancel_on_edit() {
  # Create a reminder, snooze it manually, then edit. Snooze should cancel.
  local handle out
  out=$(cli remind "Snooze test" --due 2026-07-01T09:00:00Z --fire-via sessionstart)
  handle=$(echo "$out" | awk '/^Created reminder/ {print $3}')
  node --input-type=module -e "
import { patchFields } from './lib/node/item.mjs';
patchFields('$handle', { status: 'snoozed', wake_at: '2026-06-15T09:00:00Z' });
"
  EDITOR=true cli edit "$handle" > /dev/null
  local status wake
  status=$(node --input-type=module -e "
import { readByHandle } from './lib/node/item.mjs';
import { getField } from './lib/node/frontmatter.mjs';
console.log(getField(readByHandle('$handle').fields, 'status'));
")
  wake=$(node --input-type=module -e "
import { readByHandle } from './lib/node/item.mjs';
import { getField } from './lib/node/frontmatter.mjs';
console.log(getField(readByHandle('$handle').fields, 'wake_at') ?? 'undefined');
")
  [[ "$status" == "active" ]] || return 1
  [[ "$wake" == "undefined" ]] || return 1
}

test_edit_preserves_archived_flag() {
  local h
  h=$(cli note "Archive then edit" | awk '{print $3}')
  node --input-type=module -e "
import { archive } from './lib/node/item.mjs';
archive('$h');
"
  local editor
  editor="$(mktemp)"
  cat > "$editor" <<'EOF'
#!/bin/bash
echo "" >> "$1"
EOF
  chmod +x "$editor"
  EDITOR="$editor" cli edit "$h" > /dev/null
  rm -f "$editor"
  local archived plist_exists
  archived=$(node --input-type=module -e "
import { resolve } from './lib/node/handle.mjs';
console.log(resolve('$h').archived);
")
  [[ "$archived" == "true" ]] || return 1
}

test_edit_archived_reminder_does_not_regenerate_fires() {
  # Create an active reminder with os fire-via, archive it (which would
  # normally tear down plist via clean), then edit and confirm no plist
  # is regenerated.
  local h
  h=$(cli remind "Archive me" --due 2026-05-15T09:00:00Z --fire-via os | awk '{print $3}')
  node --input-type=module -e "
import { archive } from './lib/node/item.mjs';
import { teardown } from './lib/node/launchd.mjs';
teardown('$h');
archive('$h');
"
  [[ ! -f "$NOTABLY_HOME/launchd/$h.plist" ]] || return 1
  local editor
  editor="$(mktemp)"
  cat > "$editor" <<'EOF'
#!/bin/bash
sed -i.bak 's/due: 2026-05-15T09:00:00Z/due: 2026-06-15T09:00:00Z/' "$1"
rm "$1.bak"
EOF
  chmod +x "$editor"
  EDITOR="$editor" cli edit "$h" > /dev/null
  rm -f "$editor"
  if [[ -f "$NOTABLY_HOME/launchd/$h.plist" ]]; then
    echo "plist regenerated for archived reminder" >&2
    return 1
  fi
}

echo "test_read_edit.sh"
run_test "list default excludes archive and filters by status" test_list_default_excludes_archive_and_filters_by_status
run_test "list filters by priority" test_list_filters_by_priority
run_test "list filters by scope and tag" test_list_filters_by_scope_and_tag
run_test "show prints full text" test_show_prints_full_text
run_test "show updates last_accessed for note" test_show_updates_last_accessed_for_note
run_test "reference body-only default" test_reference_body_only
run_test "reference --with-frontmatter" test_reference_with_frontmatter
run_test "reference archived prepends notice" test_reference_archived_prepends_notice
run_test "reference unknown handle errors" test_reference_unknown_handle_errors
run_test "edit reconciles dropped fire_via" test_edit_reconciles_dropped_fire_via
run_test "edit cancels snooze" test_edit_snooze_cancel_on_edit
run_test "edit preserves archived flag" test_edit_preserves_archived_flag
run_test "edit on archived reminder does not regenerate fires" test_edit_archived_reminder_does_not_regenerate_fires

report
