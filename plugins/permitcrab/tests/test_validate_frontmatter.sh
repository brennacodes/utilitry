#!/bin/bash
# Tests for skills/setup/scripts/validate-frontmatter.js.
# Run from the plugin root: bash tests/test_validate_frontmatter.sh

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PLUGIN_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
VALIDATOR="$PLUGIN_ROOT/skills/setup/scripts/validate-frontmatter.js"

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

write_file() {
  local path="$1"
  local body="$2"
  printf '%s' "$body" > "$path"
}

test_valid_frontmatter_passes() {
  local f="$TMP/valid.md"
  write_file "$f" '---
name: example
description: "a thing"
allowed-tools:
  - "Bash"
---
body'
  "$VALIDATOR" "$f" >/dev/null 2>&1
}

test_malformed_yaml_fails() {
  local f="$TMP/bad.md"
  write_file "$f" '---
name: "unterminated string
description: oops
---
body'
  local rc=0
  "$VALIDATOR" "$f" >/dev/null 2>&1 || rc=$?
  [[ $rc -ne 0 ]]
}

test_missing_opening_marker_fails() {
  local f="$TMP/no_open.md"
  write_file "$f" 'name: example
description: oops
---
body'
  local rc=0
  "$VALIDATOR" "$f" >/dev/null 2>&1 || rc=$?
  [[ $rc -ne 0 ]]
}

test_missing_closing_marker_fails() {
  local f="$TMP/no_close.md"
  write_file "$f" '---
name: example
description: oops
'
  local rc=0
  "$VALIDATOR" "$f" >/dev/null 2>&1 || rc=$?
  [[ $rc -ne 0 ]]
}

test_missing_file_fails() {
  local rc=0
  "$VALIDATOR" "$TMP/does-not-exist.md" >/dev/null 2>&1 || rc=$?
  [[ $rc -ne 0 ]]
}

test_no_args_fails() {
  local rc=0
  "$VALIDATOR" >/dev/null 2>&1 || rc=$?
  [[ $rc -ne 0 ]]
}

test_real_skill_md_passes() {
  "$VALIDATOR" "$PLUGIN_ROOT/skills/install/SKILL.md" >/dev/null 2>&1
}

echo "test_validate_frontmatter.sh"
run_test "valid frontmatter passes" test_valid_frontmatter_passes
run_test "malformed yaml fails" test_malformed_yaml_fails
run_test "missing opening marker fails" test_missing_opening_marker_fails
run_test "missing closing marker fails" test_missing_closing_marker_fails
run_test "missing file fails" test_missing_file_fails
run_test "no args fails" test_no_args_fails
run_test "real install SKILL.md passes" test_real_skill_md_passes

echo
echo "  $pass passed, $fail failed"
[[ $fail -eq 0 ]]
