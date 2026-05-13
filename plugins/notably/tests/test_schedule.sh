#!/bin/bash
# Tests for the schedule fire-via registry: registration, re-registration on
# recurrence advance via fire, and deregistration.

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

registry() {
  jq -r "$1" "$NOTABLY_HOME/schedule-registry.json" 2>/dev/null
}

test_register_writes_entry() {
  local h
  h=$(cli remind "Sched test" --due 2026-05-15T09:00:00Z --fire-via schedule | awk '{print $3}')
  [[ -f "$NOTABLY_HOME/schedule-registry.json" ]] || return 1
  registry ".\"$h\".due" | grep -q "2026-05-15" || return 1
  registry ".\"$h\".name" | grep -q "notably-$h" || return 1
}

test_recurrence_is_persisted() {
  local h
  h=$(cli remind "Sched recur" --due 2026-05-15T09:00:00Z --fire-via schedule --recurrence daily | awk '{print $3}')
  registry ".\"$h\".recurrence" | grep -q "daily" || return 1
}

test_fire_advances_registration_for_recurring() {
  local h
  h=$(cli remind "Sched fire" --due 2020-01-01T09:00:00Z --fire-via schedule --recurrence daily | awk '{print $3}')
  cli fire "$h" schedule > /dev/null
  registry ".\"$h\".due" | grep -q "2020-01-02" || return 1
}

test_fire_dismisses_non_recurring() {
  local h
  h=$(cli remind "One shot sched" --due 2020-01-01T09:00:00Z --fire-via schedule --dismiss-on-fire | awk '{print $3}')
  cli fire "$h" schedule > /dev/null
  if [[ -f "$NOTABLY_HOME/schedule-registry.json" ]]; then
    if [[ "$(registry ".\"$h\"")" != "null" ]]; then
      return 1
    fi
  fi
}

test_edit_drop_schedule_tears_down() {
  local h editor
  h=$(cli remind "Drop sched" --due 2026-05-15T09:00:00Z --fire-via sessionstart,schedule | awk '{print $3}')
  registry ".\"$h\"" | grep -qv null || return 1
  editor="$(mktemp)"
  cat > "$editor" <<'EOF'
#!/bin/bash
sed -i.bak 's/fire_via: \[sessionstart, schedule\]/fire_via: [sessionstart]/' "$1"
rm "$1.bak"
EOF
  chmod +x "$editor"
  EDITOR="$editor" cli edit "$h" > /dev/null
  rm -f "$editor"
  if [[ -f "$NOTABLY_HOME/schedule-registry.json" ]]; then
    local entry
    entry=$(registry ".\"$h\"")
    if [[ "$entry" != "null" ]]; then
      echo "schedule registry entry still present after dropping schedule from fire_via: $entry" >&2
      return 1
    fi
  fi
}

echo "test_schedule.sh"
run_test "register writes registry entry" test_register_writes_entry
run_test "recurrence is persisted in registry" test_recurrence_is_persisted
run_test "fire advances registration for recurring" test_fire_advances_registration_for_recurring
run_test "fire dismisses non-recurring" test_fire_dismisses_non_recurring
run_test "edit dropping schedule tears down registry" test_edit_drop_schedule_tears_down

report
