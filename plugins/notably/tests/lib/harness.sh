#!/bin/bash
# Shared test harness for notably bash test files.

set -uo pipefail

# Caller is expected to define SCRIPT_DIR (their own dir) before sourcing.
# We derive PLUGIN_ROOT from this file's location for robustness.
HARNESS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export PLUGIN_ROOT="$(cd "$HARNESS_DIR/../.." && pwd)"

NOTABLY_BIN="node"
export NOTABLY_BIN

# Force tests to UTC so launchd plist Hour/Day/Weekday values are predictable
# regardless of the developer's local timezone.
export TZ=UTC

pass=0
fail=0
declare -a failures

run_test() {
  local name="$1"
  shift
  if "$@" >/tmp/notably-test.out 2>/tmp/notably-test.err; then
    echo "  PASS  $name"
    pass=$((pass + 1))
  else
    echo "  FAIL  $name"
    if [[ -s /tmp/notably-test.err ]]; then
      sed 's/^/        /' /tmp/notably-test.err
    fi
    if [[ -s /tmp/notably-test.out ]]; then
      sed 's/^/        /' /tmp/notably-test.out
    fi
    fail=$((fail + 1))
    failures+=("$name")
  fi
}

with_temp_home() {
  local tmp
  tmp="$(mktemp -d)"
  export NOTABLY_HOME="$tmp/.notably"
  trap 'rm -rf "$tmp"' RETURN
}

report() {
  echo
  echo "  $pass passed, $fail failed"
  [[ $fail -eq 0 ]]
}

node_eval() {
  node --input-type=module -e "$1"
}
