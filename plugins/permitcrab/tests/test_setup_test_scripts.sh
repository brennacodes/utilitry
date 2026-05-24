#!/bin/bash
# Tests for the setup-test prepare/restore scripts and the live test runner.
# Run from the plugin root: bash tests/test_setup_test_scripts.sh
#
# These tests mutate plugins/permitcrab/skills/setup-test/SKILL.md during the
# run and call restore at the end. If any test fails, the trap also runs
# restore to leave the tree in a clean state.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PLUGIN_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
PREPARE="$PLUGIN_ROOT/skills/setup/scripts/setup-test-prepare.js"
RESTORE="$PLUGIN_ROOT/skills/setup/scripts/setup-test-restore.js"
RUNNER="$PLUGIN_ROOT/skills/setup-test/scripts/run-test-plan.js"
VALIDATOR="$PLUGIN_ROOT/skills/setup/scripts/validate-frontmatter.js"
SETUP_TEST_SKILL="$PLUGIN_ROOT/skills/setup-test/SKILL.md"
HELPERS="$SCRIPT_DIR/lib"

TMP="$(mktemp -d)"

cleanup() {
  "$RESTORE" >/dev/null 2>&1 || true
  rm -rf "$TMP"
}
trap cleanup EXIT

pass=0
fail=0

run_test() {
  local name="$1"
  shift
  "$RESTORE" >/dev/null 2>&1 || true
  if "$@"; then
    echo "  PASS  $name"
    pass=$((pass + 1))
  else
    echo "  FAIL  $name"
    fail=$((fail + 1))
  fi
}

write_perms() {
  local path="$1"
  cat > "$path" <<'EOF'
permissions:
  paths:
    - pattern: "*.md"
      access: read
  bash:
    - "^git status$"
EOF
}

write_plan() {
  local path="$1"
  cat > "$path" <<'EOF'
{
  "skill_under_test": "/fake",
  "cases": [
    {"id": "git-status", "tool": "Bash", "input": {"command": "git status"}, "expected": "approve"},
    {"id": "git-push", "tool": "Bash", "input": {"command": "git push"}, "expected": "passthrough"},
    {"id": "read-md", "tool": "Read", "input": {"file_path": "/tmp/x.md"}, "expected": "approve"},
    {"id": "write-md", "tool": "Write", "input": {"file_path": "/tmp/x.md"}, "expected": "passthrough"}
  ]
}
EOF
}

count_permissions_blocks() {
  grep -c '^permissions:' "$SETUP_TEST_SKILL"
}

test_prepare_writes_block_and_plan() {
  local perms="$TMP/perms.yaml"
  local plan="$TMP/plan.json"
  write_perms "$perms"
  write_plan "$plan"
  "$PREPARE" "$perms" "$plan" >/dev/null
  grep -q '^    - pattern: "\*\.md"' "$SETUP_TEST_SKILL" \
    && grep -q '^    - "\^git status\$"' "$SETUP_TEST_SKILL" \
    && [[ -f "$PLUGIN_ROOT/skills/setup-test/test-plan.json" ]] \
    && [[ "$(count_permissions_blocks)" -eq 1 ]] \
    && "$VALIDATOR" "$SETUP_TEST_SKILL" >/dev/null 2>&1
}

test_restore_empties_block_and_removes_plan() {
  local perms="$TMP/perms.yaml"
  local plan="$TMP/plan.json"
  write_perms "$perms"
  write_plan "$plan"
  "$PREPARE" "$perms" "$plan" >/dev/null
  "$RESTORE" >/dev/null
  grep -q '^  paths: \[\]$' "$SETUP_TEST_SKILL" \
    && grep -q '^  bash: \[\]$' "$SETUP_TEST_SKILL" \
    && [[ "$(count_permissions_blocks)" -eq 1 ]] \
    && [[ ! -f "$PLUGIN_ROOT/skills/setup-test/test-plan.json" ]] \
    && [[ ! -f "$PLUGIN_ROOT/skills/setup-test/last-report.json" ]] \
    && "$VALIDATOR" "$SETUP_TEST_SKILL" >/dev/null 2>&1
}

test_restore_is_idempotent() {
  "$RESTORE" >/dev/null
  "$RESTORE" >/dev/null
  "$RESTORE" >/dev/null
  grep -q '^  paths: \[\]$' "$SETUP_TEST_SKILL" \
    && grep -q '^  bash: \[\]$' "$SETUP_TEST_SKILL" \
    && [[ "$(count_permissions_blocks)" -eq 1 ]] \
    && "$VALIDATOR" "$SETUP_TEST_SKILL" >/dev/null 2>&1
}

test_prepare_restore_round_trip_is_byte_identical() {
  local perms="$TMP/perms.yaml"
  local plan="$TMP/plan.json"
  write_perms "$perms"
  write_plan "$plan"
  local before_sha
  before_sha=$(shasum "$SETUP_TEST_SKILL" | awk '{print $1}')
  "$PREPARE" "$perms" "$plan" >/dev/null
  "$RESTORE" >/dev/null
  local after_sha
  after_sha=$(shasum "$SETUP_TEST_SKILL" | awk '{print $1}')
  [[ "$before_sha" == "$after_sha" ]]
}

test_prepare_rejects_malformed_perms_yaml() {
  local perms="$TMP/bad.yaml"
  local plan="$TMP/plan.json"
  cat > "$perms" <<'EOF'
permissions:
  paths:
    - "unterminated
EOF
  write_plan "$plan"
  local before_sha
  before_sha=$(shasum "$SETUP_TEST_SKILL" | awk '{print $1}')
  local rc=0
  "$PREPARE" "$perms" "$plan" >/dev/null 2>&1 || rc=$?
  local after_sha
  after_sha=$(shasum "$SETUP_TEST_SKILL" | awk '{print $1}')
  [[ $rc -ne 0 ]] && [[ "$before_sha" == "$after_sha" ]]
}

test_prepare_rejects_perms_yaml_without_top_level_key() {
  local perms="$TMP/no_key.yaml"
  local plan="$TMP/plan.json"
  cat > "$perms" <<'EOF'
paths:
  - pattern: "*.md"
    access: read
EOF
  write_plan "$plan"
  local rc=0
  "$PREPARE" "$perms" "$plan" >/dev/null 2>&1 || rc=$?
  [[ $rc -ne 0 ]]
}

test_runner_reports_all_pass_for_aligned_plan() {
  local perms="$TMP/perms.yaml"
  local plan="$TMP/plan.json"
  write_perms "$perms"
  write_plan "$plan"
  "$PREPARE" "$perms" "$plan" >/dev/null
  "$RUNNER" >"$TMP/out.txt" 2>&1
  local rc=$?
  local failed_count
  failed_count=$(node "$HELPERS/get-field.js" failed "$PLUGIN_ROOT/skills/setup-test/last-report.json")
  [[ $rc -eq 0 ]] \
    && grep -q "4 passed, 0 failed" "$TMP/out.txt" \
    && [[ -f "$PLUGIN_ROOT/skills/setup-test/last-report.json" ]] \
    && [[ "$failed_count" == "0" ]]
}

test_runner_reports_failure_on_mismatch() {
  local perms="$TMP/perms.yaml"
  local plan="$TMP/plan.json"
  write_perms "$perms"
  cat > "$plan" <<'EOF'
{
  "cases": [
    {"id": "should-not-approve", "tool": "Bash", "input": {"command": "git push"}, "expected": "approve"}
  ]
}
EOF
  "$PREPARE" "$perms" "$plan" >/dev/null
  local rc=0
  "$RUNNER" >"$TMP/out.txt" 2>&1 || rc=$?
  local failed_count
  failed_count=$(node "$HELPERS/get-field.js" failed "$PLUGIN_ROOT/skills/setup-test/last-report.json")
  [[ $rc -ne 0 ]] \
    && grep -q "FAIL" "$TMP/out.txt" \
    && [[ "$failed_count" == "1" ]]
}

test_runner_warns_on_untestable() {
  local perms="$TMP/perms.yaml"
  local plan="$TMP/plan.json"
  write_perms "$perms"
  cat > "$plan" <<'EOF'
{
  "cases": [
    {"id": "skip-me", "tool": "Bash", "input": {"command": ""}, "expected": "untestable", "reason": "no literal anchor"}
  ]
}
EOF
  "$PREPARE" "$perms" "$plan" >/dev/null
  "$RUNNER" >"$TMP/out.txt" 2>&1
  local rc=$?
  local untestable_count
  untestable_count=$(node "$HELPERS/get-field.js" untestable "$PLUGIN_ROOT/skills/setup-test/last-report.json")
  [[ $rc -eq 0 ]] \
    && grep -q "WARN" "$TMP/out.txt" \
    && [[ "$untestable_count" == "1" ]]
}

echo "test_setup_test_scripts.sh"
run_test "prepare writes block and plan, keeps yaml valid" test_prepare_writes_block_and_plan
run_test "restore empties block and removes plan" test_restore_empties_block_and_removes_plan
run_test "restore is idempotent" test_restore_is_idempotent
run_test "prepare/restore round trip is byte-identical" test_prepare_restore_round_trip_is_byte_identical
run_test "prepare rejects malformed perms yaml" test_prepare_rejects_malformed_perms_yaml
run_test "prepare rejects perms yaml without permissions key" test_prepare_rejects_perms_yaml_without_top_level_key
run_test "runner reports all pass for aligned plan" test_runner_reports_all_pass_for_aligned_plan
run_test "runner reports failure on mismatch" test_runner_reports_failure_on_mismatch
run_test "runner warns on untestable case" test_runner_warns_on_untestable

echo
echo "  $pass passed, $fail failed"
[[ $fail -eq 0 ]]
