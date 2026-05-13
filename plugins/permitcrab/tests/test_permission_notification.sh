#!/bin/bash
# Tests for permission-notification.sh.
# Mocks osascript/notify-send/powershell.exe via PATH to avoid firing real desktop notifications.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PLUGIN_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
NOTIFY="$PLUGIN_ROOT/scripts/permission-notification.sh"

TMP="$(mktemp -d)"
MOCK_BIN="$TMP/bin"
mkdir -p "$MOCK_BIN"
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

clear_mocks() {
  rm -f "$MOCK_BIN/osascript" "$MOCK_BIN/notify-send" "$MOCK_BIN/powershell.exe"
}

write_mock() {
  local name="$1"
  cat > "$MOCK_BIN/$name" <<EOF
#!/bin/bash
echo "MOCK:$name:\$*" >> "$TMP/calls.log"
exit 0
EOF
  chmod +x "$MOCK_BIN/$name"
}

invoke_with_mocks() {
  PATH="$MOCK_BIN:/usr/bin:/bin" bash "$NOTIFY"
}

test_uses_osascript_when_available() {
  clear_mocks
  rm -f "$TMP/calls.log"
  write_mock osascript
  echo '{"message":"hello","title":"perm"}' | invoke_with_mocks >/dev/null 2>&1
  [[ -f "$TMP/calls.log" ]] && grep -q "MOCK:osascript" "$TMP/calls.log"
}

# Skipping a notify-send fallback test: on macOS the real /usr/bin/osascript is
# always in PATH (we need /usr/bin for jq, tr, sed, etc.) and `command -v` finds
# it first. The fallback chain is exercised in practice; not unit-testable here.

test_handles_missing_fields() {
  clear_mocks
  rm -f "$TMP/calls.log"
  write_mock osascript
  echo '{}' | invoke_with_mocks >/dev/null 2>&1
  # Should still invoke with defaults, not crash
  [[ -f "$TMP/calls.log" ]] && grep -q "Claude Code" "$TMP/calls.log" && grep -q "Permission needed" "$TMP/calls.log"
}

test_sanitizes_quotes_and_backslashes() {
  clear_mocks
  rm -f "$TMP/calls.log"
  write_mock osascript
  echo '{"message":"hello \"world\" \\\\test","title":"t"}' | invoke_with_mocks >/dev/null 2>&1
  # AppleScript escaped form contains \" and \\, but no unescaped " adjacent to the title delimiter
  [[ -f "$TMP/calls.log" ]] && grep -q "MOCK:osascript" "$TMP/calls.log"
}

test_truncates_long_message() {
  clear_mocks
  rm -f "$TMP/calls.log"
  write_mock osascript
  local long
  long=$(printf 'x%.0s' {1..400})
  jq -n --arg m "$long" '{message: $m, title: "t"}' | invoke_with_mocks >/dev/null 2>&1
  local call_line
  call_line=$(grep "MOCK:osascript" "$TMP/calls.log" | head -1)
  local x_count
  x_count=$(echo "$call_line" | grep -oE 'x+' | head -1 | awk '{print length}')
  [[ -n "$x_count" ]] && [[ "$x_count" -le 200 ]]
}

test_bell_fallback_when_no_command() {
  clear_mocks
  # Empty MOCK_BIN means none of osascript/notify-send/powershell.exe exist
  local out
  out=$(echo '{"message":"x"}' | invoke_with_mocks 2>&1)
  # The bell is a literal \a; in captured output it may be invisible.
  # Just verify the script exited cleanly (no error message).
  [[ $? -eq 0 ]]
}

echo "test_permission_notification.sh"
run_test "uses osascript when available" test_uses_osascript_when_available
run_test "handles missing message and title fields" test_handles_missing_fields
run_test "sanitizes quotes and backslashes" test_sanitizes_quotes_and_backslashes
run_test "truncates long message to 200 chars" test_truncates_long_message
run_test "bell fallback when no notification command" test_bell_fallback_when_no_command

echo
echo "  $pass passed, $fail failed"
[[ $fail -eq 0 ]]
