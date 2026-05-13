#!/bin/bash
# Tests for launchd plist generation, snooze rewrite, and the fire wrapper path.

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

plist_for() {
  echo "$NOTABLY_HOME/launchd/$1.plist"
}

test_one_shot_plist_has_full_calendar_interval() {
  local h
  h=$(cli remind "Once" --due 2026-07-04T13:30:00Z --fire-via os | awk '{print $3}')
  local plist; plist="$(plist_for "$h")"
  grep -q "<key>Minute</key>" "$plist" || return 1
  grep -q "<integer>30</integer>" "$plist" || return 1
  grep -q "<key>Hour</key>" "$plist" || return 1
  grep -q "<integer>13</integer>" "$plist" || return 1
  grep -q "<key>Day</key>" "$plist" || return 1
  grep -q "<integer>4</integer>" "$plist" || return 1
  grep -q "<key>Month</key>" "$plist" || return 1
  grep -q "<integer>7</integer>" "$plist" || return 1
  cli destroy "$h" > /dev/null
}

test_daily_plist_has_only_hour_and_minute() {
  local h
  h=$(cli remind "Daily" --due 2026-05-15T09:15:00Z --fire-via os --recurrence daily | awk '{print $3}')
  local plist; plist="$(plist_for "$h")"
  grep -q "<key>Hour</key>" "$plist" || return 1
  grep -q "<integer>15</integer>" "$plist" || return 1
  if grep -q "<key>Day</key>" "$plist"; then
    echo "daily plist should not have Day" >&2
    return 1
  fi
  if grep -q "<key>Month</key>" "$plist"; then
    return 1
  fi
  if grep -q "<key>Weekday</key>" "$plist"; then
    return 1
  fi
  cli destroy "$h" > /dev/null
}

test_weekly_plist_has_weekday() {
  local h
  h=$(cli remind "Weekly" --due 2026-05-15T09:00:00Z --fire-via os --recurrence weekly | awk '{print $3}')
  local plist; plist="$(plist_for "$h")"
  grep -q "<key>Weekday</key>" "$plist" || return 1
  cli destroy "$h" > /dev/null
}

test_weekdays_plist_has_five_entries() {
  local h
  h=$(cli remind "Standup" --due 2026-05-15T09:30:00Z --fire-via os --recurrence weekdays | awk '{print $3}')
  local plist; plist="$(plist_for "$h")"
  local count
  count=$(grep -c "<key>Weekday</key>" "$plist")
  [[ "$count" == "5" ]] || return 1
  cli destroy "$h" > /dev/null
}

test_monthly_plist_has_day() {
  local h
  h=$(cli remind "Rent" --due 2026-06-01T09:00:00Z --fire-via os --recurrence monthly | awk '{print $3}')
  local plist; plist="$(plist_for "$h")"
  grep -q "<key>Day</key>" "$plist" || return 1
  grep -q "<integer>1</integer>" "$plist" || return 1
  if grep -q "<key>Month</key>" "$plist"; then
    return 1
  fi
  cli destroy "$h" > /dev/null
}

test_program_arguments_invoke_wrapper() {
  local h
  h=$(cli remind "Wrap" --due 2026-05-15T09:00:00Z --fire-via os | awk '{print $3}')
  local plist; plist="$(plist_for "$h")"
  grep -q "launchd-wrapper.sh" "$plist" || return 1
  grep -q "<string>$h</string>" "$plist" || return 1
  cli destroy "$h" > /dev/null
}

test_teardown_removes_plist() {
  local h
  h=$(cli remind "Teardown" --due 2026-05-15T09:00:00Z --fire-via os | awk '{print $3}')
  node --input-type=module -e "
import { teardown } from './lib/node/launchd.mjs';
teardown('$h');
"
  if [[ -f "$(plist_for "$h")" ]]; then return 1; fi
  cli destroy "$h" > /dev/null
}

test_snooze_rewrite_creates_one_shot_plist() {
  local h
  h=$(cli remind "Snz" --due 2026-05-15T09:00:00Z --fire-via os --recurrence daily | awk '{print $3}')
  node --input-type=module -e "
import { snoozeRewrite } from './lib/node/launchd.mjs';
snoozeRewrite('$h', '2026-05-15T14:00:00Z');
"
  local plist; plist="$(plist_for "$h")"
  grep -q "<integer>14</integer>" "$plist" || return 1
  grep -q "<key>Day</key>" "$plist" || return 1
  cli destroy "$h" > /dev/null
}

test_fire_subcommand_records_history_and_advances_daily() {
  local h
  h=$(cli remind "Fire test" --due 2020-01-01T09:00:00Z --fire-via os --recurrence daily | awk '{print $3}')
  cli fire "$h" os > /dev/null
  local history_count due
  history_count=$(node --input-type=module -e "
import { readByHandle } from './lib/node/item.mjs';
import { getField } from './lib/node/frontmatter.mjs';
console.log((getField(readByHandle('$h').fields, 'fired_history') ?? []).length);
")
  [[ "$history_count" == "1" ]] || return 1
  due=$(node --input-type=module -e "
import { readByHandle } from './lib/node/item.mjs';
import { getField } from './lib/node/frontmatter.mjs';
console.log(getField(readByHandle('$h').fields, 'due'));
")
  [[ "$due" == "2020-01-02T09:00:00Z" ]] || return 1
  cli destroy "$h" > /dev/null
}

test_fire_dismiss_on_fire_flips_to_inactive() {
  local h
  h=$(cli remind "Dismiss" --due 2020-01-01T09:00:00Z --fire-via os --dismiss-on-fire | awk '{print $3}')
  cli fire "$h" os > /dev/null
  local status
  status=$(node --input-type=module -e "
import { readByHandle } from './lib/node/item.mjs';
import { getField } from './lib/node/frontmatter.mjs';
console.log(getField(readByHandle('$h').fields, 'status'));
")
  [[ "$status" == "inactive" ]] || return 1
  if [[ -f "$(plist_for "$h")" ]]; then return 1; fi
}

test_fired_log_written() {
  local h
  h=$(cli remind "Logged" --due 2020-01-01T09:00:00Z --fire-via os | awk '{print $3}')
  cli fire "$h" os > /dev/null
  [[ -f "$NOTABLY_HOME/log/fired.log" ]] || return 1
  grep -q "\"handle\":\"$h\"" "$NOTABLY_HOME/log/fired.log" || return 1
}

test_fire_keeps_status_active_when_other_mechanisms_remain() {
  local h
  h=$(cli remind "Multi" --due 2020-01-01T09:00:00Z --fire-via os,schedule | awk '{print $3}')
  cli fire "$h" os > /dev/null
  local status
  status=$(node --input-type=module -e "
import { readByHandle } from './lib/node/item.mjs';
import { getField } from './lib/node/frontmatter.mjs';
console.log(getField(readByHandle('$h').fields, 'status'));
")
  [[ "$status" == "active" ]] || return 1
}

test_fire_concurrent_writes_dont_clobber() {
  local h
  h=$(cli remind "Concurrent" --due 2020-01-01T09:00:00Z --fire-via os,schedule | awk '{print $3}')
  cli fire "$h" os > /dev/null &
  cli fire "$h" schedule > /dev/null &
  wait
  local count
  count=$(node --input-type=module -e "
import { readByHandle } from './lib/node/item.mjs';
import { getField } from './lib/node/frontmatter.mjs';
console.log((getField(readByHandle('$h').fields, 'fired_history') ?? []).length);
")
  [[ "$count" == "2" ]] || { echo "expected 2 history entries, got $count" >&2; return 1; }
}

test_sessionstart_rearm_rewrites_os_plist_to_original_due() {
  local h plist
  h=$(cli remind "Snz plist" --due 2026-05-15T09:00:00Z --fire-via sessionstart,os | awk '{print $3}')
  plist="$NOTABLY_HOME/launchd/$h.plist"
  # Snooze: rewrite plist to a future wake time, then have surface rearm it.
  node --input-type=module -e "
import { patchFields } from './lib/node/item.mjs';
import { snoozeRewrite } from './lib/node/launchd.mjs';
patchFields('$h', { status: 'snoozed', wake_at: '2020-01-01T00:00:00Z' });
snoozeRewrite('$h', '2020-01-01T00:00:00Z');
"
  # Plist should now reflect the snooze wake time.
  grep -q "<integer>0</integer>" "$plist" || return 1
  cli surface > /dev/null
  # After re-arm, plist should reflect the original due hour (9), not 0.
  grep -q "<key>Hour</key>" "$plist" || return 1
  if ! awk '/<key>Hour<\/key>/{getline; print}' "$plist" | head -1 | grep -q "<integer>9</integer>"; then
    echo "post-rearm plist did not restore original due hour" >&2
    return 1
  fi
}

test_fire_recurring_concurrent_does_not_over_advance() {
  # Two concurrent fires of a daily reminder should produce exactly 2 history
  # entries and advance `due` by exactly 2 days (not 1, not 4).
  local h
  h=$(cli remind "Race" --due 2020-01-01T09:00:00Z --fire-via os,schedule --recurrence daily | awk '{print $3}')
  cli fire "$h" os > /dev/null &
  cli fire "$h" schedule > /dev/null &
  wait
  local history due
  history=$(node --input-type=module -e "
import { readByHandle } from './lib/node/item.mjs';
import { getField } from './lib/node/frontmatter.mjs';
console.log((getField(readByHandle('$h').fields, 'fired_history') ?? []).length);
")
  due=$(node --input-type=module -e "
import { readByHandle } from './lib/node/item.mjs';
import { getField } from './lib/node/frontmatter.mjs';
console.log(getField(readByHandle('$h').fields, 'due'));
")
  [[ "$history" == "2" ]] || { echo "expected 2 history entries, got $history" >&2; return 1; }
  [[ "$due" == "2020-01-03T09:00:00Z" ]] || { echo "expected due 2020-01-03, got $due" >&2; return 1; }
}

test_plist_uses_local_time_under_non_utc_tz() {
  # With TZ=America/Los_Angeles (UTC-8/-7 depending on DST), 2026-05-15T09:00:00Z
  # is 02:00 local on Friday. The plist Hour should be 2, not 9.
  local h plist plist_hour
  h=$(TZ=America/Los_Angeles cli remind "TZ test" --due 2026-05-15T09:00:00Z --fire-via os | awk '{print $3}')
  plist="$NOTABLY_HOME/launchd/$h.plist"
  plist_hour=$(awk '/<key>Hour<\/key>/{getline; print}' "$plist" | sed -E 's/[^0-9]//g' | head -1)
  if [[ "$plist_hour" != "2" ]]; then
    echo "expected local-time hour 2 under TZ=America/Los_Angeles, got $plist_hour" >&2
    return 1
  fi
  cli destroy "$h" > /dev/null
}

test_weekdays_plist_correct_at_midnight_utc_boundary() {
  # 2026-05-15 is a Friday in UTC. Hour 23:30 UTC is still Friday in UTC.
  # With TZ=UTC the local weekday should be 5 (Friday).
  local h
  h=$(cli remind "Late Friday" --due 2026-05-15T23:30:00Z --fire-via os --recurrence weekdays | awk '{print $3}')
  local plist; plist="$NOTABLY_HOME/launchd/$h.plist"
  # Weekday entries should cover Mon-Fri (1-5).
  for wd in 1 2 3 4 5; do
    grep -q "<integer>$wd</integer>" "$plist" || { echo "missing weekday $wd in plist" >&2; return 1; }
  done
  cli destroy "$h" > /dev/null
}

echo "test_launchd.sh"
run_test "one-shot plist has full calendar interval" test_one_shot_plist_has_full_calendar_interval
run_test "daily plist has only hour and minute" test_daily_plist_has_only_hour_and_minute
run_test "weekly plist has Weekday" test_weekly_plist_has_weekday
run_test "weekdays plist has five Weekday entries" test_weekdays_plist_has_five_entries
run_test "monthly plist has Day" test_monthly_plist_has_day
run_test "ProgramArguments invoke wrapper" test_program_arguments_invoke_wrapper
run_test "teardown removes plist" test_teardown_removes_plist
run_test "snooze rewrite creates one-shot plist" test_snooze_rewrite_creates_one_shot_plist
run_test "fire subcommand records history and advances daily" test_fire_subcommand_records_history_and_advances_daily
run_test "fire with dismiss-on-fire flips to inactive" test_fire_dismiss_on_fire_flips_to_inactive
run_test "fired.log entry is written" test_fired_log_written
run_test "fire keeps status active when other mechanisms remain" test_fire_keeps_status_active_when_other_mechanisms_remain
run_test "fire concurrent writes do not clobber history" test_fire_concurrent_writes_dont_clobber
run_test "sessionstart re-arm rewrites os plist to original due" test_sessionstart_rearm_rewrites_os_plist_to_original_due
run_test "concurrent recurring fires advance exactly once each" test_fire_recurring_concurrent_does_not_over_advance
run_test "plist uses local time under non-UTC TZ" test_plist_uses_local_time_under_non_utc_tz
run_test "weekdays plist correct on day-of-week" test_weekdays_plist_correct_at_midnight_utc_boundary

report
