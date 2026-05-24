#!/bin/bash
# Tests for install.sh and ensure-installed.sh.
# Run from the plugin root: bash tests/test_install.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PLUGIN_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

TEST_HOME="$(mktemp -d)"
trap 'rm -rf "$TEST_HOME"' EXIT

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

install_to_fake_home() {
  HOME="$TEST_HOME" CLAUDE_PLUGIN_ROOT="$PLUGIN_ROOT" bash "$PLUGIN_ROOT/scripts/install.sh" >/dev/null
}

test_fresh_install_creates_scripts() {
  rm -rf "$TEST_HOME/.permitcrab"
  install_to_fake_home
  [[ -x "$TEST_HOME/.permitcrab/resolve-permissions.js" ]] || return 1
  [[ -x "$TEST_HOME/.permitcrab/auto-deny-dangerous.js" ]] || return 1
  [[ -x "$TEST_HOME/.permitcrab/permission-notification.js" ]] || return 1
  [[ -f "$TEST_HOME/.permitcrab/VERSION" ]] || return 1
}

test_install_writes_correct_version() {
  install_to_fake_home
  local installed plugin
  installed=$(tr -d '[:space:]' < "$TEST_HOME/.permitcrab/VERSION")
  plugin=$(tr -d '[:space:]' < "$PLUGIN_ROOT/VERSION")
  [[ "$installed" == "$plugin" ]]
}

test_install_is_idempotent() {
  install_to_fake_home
  install_to_fake_home
  install_to_fake_home
  [[ -x "$TEST_HOME/.permitcrab/resolve-permissions.js" ]]
}

test_install_fails_with_missing_source() {
  local broken="$(mktemp -d)"
  mkdir -p "$broken/scripts/lib"
  echo "0.0.1" > "$broken/VERSION"
  cp "$PLUGIN_ROOT/scripts/install.sh" "$broken/scripts/"
  if HOME="$TEST_HOME" CLAUDE_PLUGIN_ROOT="$broken" bash "$broken/scripts/install.sh" >/dev/null 2>&1; then
    rm -rf "$broken"
    return 1
  fi
  rm -rf "$broken"
}

test_ensure_installed_no_op_when_current() {
  install_to_fake_home
  local marker="# test-marker-$$"
  echo "$marker" >> "$TEST_HOME/.permitcrab/resolve-permissions.js"
  HOME="$TEST_HOME" CLAUDE_PLUGIN_ROOT="$PLUGIN_ROOT" bash "$PLUGIN_ROOT/scripts/ensure-installed.sh" >/dev/null 2>&1
  grep -q "$marker" "$TEST_HOME/.permitcrab/resolve-permissions.js"
}

test_ensure_installed_repairs_missing() {
  rm -rf "$TEST_HOME/.permitcrab"
  HOME="$TEST_HOME" CLAUDE_PLUGIN_ROOT="$PLUGIN_ROOT" bash "$PLUGIN_ROOT/scripts/ensure-installed.sh" >/dev/null 2>&1
  [[ -x "$TEST_HOME/.permitcrab/resolve-permissions.js" ]]
}

test_ensure_installed_repairs_version_drift() {
  install_to_fake_home
  echo "9.9.9-stale" > "$TEST_HOME/.permitcrab/VERSION"
  HOME="$TEST_HOME" CLAUDE_PLUGIN_ROOT="$PLUGIN_ROOT" bash "$PLUGIN_ROOT/scripts/ensure-installed.sh" >/dev/null 2>&1
  local installed plugin
  installed=$(tr -d '[:space:]' < "$TEST_HOME/.permitcrab/VERSION")
  plugin=$(tr -d '[:space:]' < "$PLUGIN_ROOT/VERSION")
  [[ "$installed" == "$plugin" ]]
}

test_uninstall_removes_scripts() {
  install_to_fake_home
  HOME="$TEST_HOME" bash "$PLUGIN_ROOT/scripts/uninstall.sh" >/dev/null 2>&1
  [[ ! -e "$TEST_HOME/.permitcrab/resolve-permissions.js" ]]
}

test_uninstall_safe_on_missing_install() {
  rm -rf "$TEST_HOME/.permitcrab"
  HOME="$TEST_HOME" bash "$PLUGIN_ROOT/scripts/uninstall.sh" >/dev/null 2>&1
}

test_uninstall_preserves_security_log() {
  install_to_fake_home
  echo "[2026-05-11] test log entry" > "$TEST_HOME/.permitcrab/security.log"
  HOME="$TEST_HOME" bash "$PLUGIN_ROOT/scripts/uninstall.sh" >/dev/null 2>&1
  [[ -f "$TEST_HOME/.permitcrab/security.log" ]] && grep -q "test log entry" "$TEST_HOME/.permitcrab/security.log"
}

test_install_creates_lib_directory() {
  rm -rf "$TEST_HOME/.permitcrab"
  install_to_fake_home
  [[ -d "$TEST_HOME/.permitcrab/lib" ]] || return 1
  [[ -f "$TEST_HOME/.permitcrab/lib/js-yaml.js" ]] || return 1
  [[ -f "$TEST_HOME/.permitcrab/lib/permissions.js" ]] || return 1
  [[ -f "$TEST_HOME/.permitcrab/lib/io.js" ]] || return 1
}

test_install_removes_stale_sh_files() {
  rm -rf "$TEST_HOME/.permitcrab"
  mkdir -p "$TEST_HOME/.permitcrab"
  echo "stale" > "$TEST_HOME/.permitcrab/resolve-permissions.sh"
  echo "stale" > "$TEST_HOME/.permitcrab/auto-deny-dangerous.sh"
  echo "stale" > "$TEST_HOME/.permitcrab/permission-notification.sh"
  install_to_fake_home
  [[ ! -e "$TEST_HOME/.permitcrab/resolve-permissions.sh" ]] || return 1
  [[ ! -e "$TEST_HOME/.permitcrab/auto-deny-dangerous.sh" ]] || return 1
  [[ ! -e "$TEST_HOME/.permitcrab/permission-notification.sh" ]] || return 1
  [[ -x "$TEST_HOME/.permitcrab/resolve-permissions.js" ]] || return 1
}

test_uninstall_removes_lib() {
  install_to_fake_home
  HOME="$TEST_HOME" bash "$PLUGIN_ROOT/scripts/uninstall.sh" >/dev/null 2>&1
  [[ ! -d "$TEST_HOME/.permitcrab/lib" ]]
}

echo "test_install.sh"
run_test "fresh install creates scripts" test_fresh_install_creates_scripts
run_test "install writes correct version" test_install_writes_correct_version
run_test "install is idempotent" test_install_is_idempotent
run_test "install fails with missing source script" test_install_fails_with_missing_source
run_test "ensure-installed is a no-op when current" test_ensure_installed_no_op_when_current
run_test "ensure-installed repairs missing scripts" test_ensure_installed_repairs_missing
run_test "ensure-installed repairs version drift" test_ensure_installed_repairs_version_drift
run_test "uninstall removes scripts" test_uninstall_removes_scripts
run_test "uninstall is safe on missing install" test_uninstall_safe_on_missing_install
run_test "uninstall preserves security.log" test_uninstall_preserves_security_log
run_test "install creates lib/ with required modules" test_install_creates_lib_directory
run_test "install removes stale .sh files from destination" test_install_removes_stale_sh_files
run_test "uninstall removes lib/" test_uninstall_removes_lib

echo
echo "  $pass passed, $fail failed"
[[ $fail -eq 0 ]]
