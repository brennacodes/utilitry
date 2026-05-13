#!/bin/bash
# Tests for resolve-permissions.sh.
# Run from the plugin root: bash tests/test_resolve_permissions.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PLUGIN_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
RESOLVER="$PLUGIN_ROOT/scripts/resolve-permissions.sh"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

pass=0
fail=0

run_test() {
  local name="$1"
  shift
  if "$@"; then
    echo "  PASS  $name"
    pass=$((pass + 1))
  else
    echo "  FAIL  $name"
    fail=$((fail + 1))
  fi
}

write_skill() {
  local dir="$1"
  local body="$2"
  mkdir -p "$dir"
  printf '%s\n' "$body" > "$dir/SKILL.md"
}

bash_request() {
  local cmd="$1"
  jq -n --arg c "$cmd" '{tool_name: "Bash", tool_input: {command: $c}}'
}

read_request() {
  local path="$1"
  jq -n --arg p "$path" '{tool_name: "Read", tool_input: {file_path: $p}}'
}

write_request() {
  local path="$1"
  jq -n --arg p "$path" '{tool_name: "Write", tool_input: {file_path: $p}}'
}

decision_of() {
  local input
  input=$(cat)
  if [[ -z "$input" ]]; then
    echo "passthrough"
    return 0
  fi
  echo "$input" | jq -r '.hookSpecificOutput.decision.behavior // "passthrough"' 2>/dev/null || echo "passthrough"
}

test_approves_matching_bash_pattern() {
  local skill="$TMP/skill1"
  write_skill "$skill" '---
name: test
permissions:
  bash:
    - "^git status$"
---
body'
  local out
  out=$(bash_request "git status" | bash "$RESOLVER" bash "$skill")
  [[ "$(echo "$out" | decision_of)" == "allow" ]]
}

test_falls_through_on_unmatched_bash() {
  local skill="$TMP/skill2"
  write_skill "$skill" '---
name: test
permissions:
  bash:
    - "^git status$"
---
body'
  local out
  out=$(bash_request "git push" | bash "$RESOLVER" bash "$skill")
  [[ "$(echo "$out" | decision_of)" == "passthrough" ]]
}

test_denies_chaining_operators() {
  local skill="$TMP/skill3"
  write_skill "$skill" '---
name: test
permissions:
  bash:
    - "^git status"
---
body'
  local out
  out=$(bash_request "git status; rm -rf /" | bash "$RESOLVER" bash "$skill")
  [[ "$(echo "$out" | decision_of)" == "deny" ]]
}

test_denies_find_with_exec() {
  local skill="$TMP/skill4"
  write_skill "$skill" '---
name: test
permissions:
  bash:
    - "^find "
---
body'
  local out
  out=$(bash_request "find . -name foo -exec rm {} \\;" | bash "$RESOLVER" bash "$skill")
  [[ "$(echo "$out" | decision_of)" == "deny" ]]
}

test_skips_permissive_pattern() {
  local skill="$TMP/skill5"
  write_skill "$skill" '---
name: test
permissions:
  bash:
    - ".*"
---
body'
  local out
  out=$(bash_request "git status" | bash "$RESOLVER" bash "$skill")
  [[ "$(echo "$out" | decision_of)" == "passthrough" ]]
}

test_falls_through_without_skill_dir() {
  local out
  out=$(bash_request "git status" | bash "$RESOLVER" bash "")
  [[ "$(echo "$out" | decision_of)" == "passthrough" ]]
}

test_falls_through_when_skill_md_missing() {
  local skill="$TMP/skill6"
  mkdir -p "$skill"
  local out
  out=$(bash_request "git status" | bash "$RESOLVER" bash "$skill")
  [[ "$(echo "$out" | decision_of)" == "passthrough" ]]
}

test_falls_through_when_no_permissions_block() {
  local skill="$TMP/skill7"
  write_skill "$skill" '---
name: test
---
body'
  local out
  out=$(bash_request "git status" | bash "$RESOLVER" bash "$skill")
  [[ "$(echo "$out" | decision_of)" == "passthrough" ]]
}

test_derives_tool_type_from_tool_name() {
  local skill="$TMP/skill8"
  write_skill "$skill" '---
name: test
permissions:
  bash:
    - "^git status$"
---
body'
  local out
  out=$(bash_request "git status" | bash "$RESOLVER" auto "$skill")
  [[ "$(echo "$out" | decision_of)" == "allow" ]]
}

test_approves_matching_read_path() {
  local skill="$TMP/skill9"
  write_skill "$skill" '---
name: test
permissions:
  paths:
    - pattern: "*.md"
      access: read
---
body'
  local out
  out=$(read_request "$TMP/notes.md" | bash "$RESOLVER" read "$skill")
  [[ "$(echo "$out" | decision_of)" == "allow" ]]
}

test_does_not_approve_read_for_write_access_only() {
  local skill="$TMP/skill10"
  write_skill "$skill" '---
name: test
permissions:
  paths:
    - pattern: "*.md"
      access: write
---
body'
  local out
  out=$(read_request "$TMP/notes.md" | bash "$RESOLVER" read "$skill")
  [[ "$(echo "$out" | decision_of)" == "passthrough" ]]
}

test_approves_write_with_both_access() {
  local skill="$TMP/skill11"
  write_skill "$skill" '---
name: test
permissions:
  paths:
    - pattern: "*.md"
      access: both
---
body'
  local out
  out=$(write_request "$TMP/notes.md" | bash "$RESOLVER" write "$skill")
  [[ "$(echo "$out" | decision_of)" == "allow" ]]
}

test_denies_path_with_shell_operators() {
  local skill="$TMP/skill12"
  write_skill "$skill" '---
name: test
permissions:
  paths:
    - pattern: "*.md"
      access: read
---
body'
  local out
  out=$(read_request "$TMP/bad;rm.md" | bash "$RESOLVER" read "$skill")
  [[ "$(echo "$out" | decision_of)" == "deny" ]]
}

test_writes_debug_log_when_enabled() {
  local skill="$TMP/skill13"
  write_skill "$skill" '---
name: test
permissions:
  bash:
    - "^git status$"
---
body'
  local debug_dir="$TMP/debug-project"
  mkdir -p "$debug_dir"
  rm -f "$debug_dir/.claude/local/permitcrab-debug.log"
  PERMITCRAB_DEBUG=1 CLAUDE_PROJECT_DIR="$debug_dir" bash_request "git status" | PERMITCRAB_DEBUG=1 CLAUDE_PROJECT_DIR="$debug_dir" bash "$RESOLVER" bash "$skill" >/dev/null
  [[ -f "$debug_dir/.claude/local/permitcrab-debug.log" ]] && grep -q "bash request" "$debug_dir/.claude/local/permitcrab-debug.log"
}

test_no_debug_log_when_disabled() {
  local skill="$TMP/skill14"
  write_skill "$skill" '---
name: test
permissions:
  bash:
    - "^git status$"
---
body'
  local debug_dir="$TMP/debug-off"
  mkdir -p "$debug_dir"
  rm -rf "$debug_dir/.claude"
  bash_request "git status" | bash "$RESOLVER" bash "$skill" >/dev/null
  [[ ! -f "$debug_dir/.claude/local/permitcrab-debug.log" ]]
}

echo "test_resolve_permissions.sh"
run_test "approves matching bash pattern" test_approves_matching_bash_pattern
run_test "falls through on unmatched bash" test_falls_through_on_unmatched_bash
run_test "denies chaining operators" test_denies_chaining_operators
run_test "denies find -exec" test_denies_find_with_exec
run_test "skips trivially permissive pattern" test_skips_permissive_pattern
run_test "falls through without skill dir" test_falls_through_without_skill_dir
run_test "falls through when SKILL.md missing" test_falls_through_when_skill_md_missing
run_test "falls through when no permissions block" test_falls_through_when_no_permissions_block
run_test "derives tool type from tool_name (Bash)" test_derives_tool_type_from_tool_name
run_test "approves matching read path" test_approves_matching_read_path
run_test "does not approve read when access=write only" test_does_not_approve_read_for_write_access_only
run_test "approves write when access=both" test_approves_write_with_both_access
run_test "denies path with shell operators" test_denies_path_with_shell_operators
run_test "writes debug log when PERMITCRAB_DEBUG=1" test_writes_debug_log_when_enabled
run_test "no debug log when PERMITCRAB_DEBUG unset" test_no_debug_log_when_disabled

echo
echo "  $pass passed, $fail failed"
[[ $fail -eq 0 ]]
