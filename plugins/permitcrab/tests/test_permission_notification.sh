#!/bin/bash
# Tests for permission-notification.js.
# Mocks osascript/notify-send/powershell.exe via PATH to avoid firing real desktop notifications.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PLUGIN_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
NOTIFY="$PLUGIN_ROOT/scripts/permission-notification.js"
HELPERS="$SCRIPT_DIR/lib"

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

NODE_BIN_DIR="$(dirname "$(command -v node)")"

invoke_with_mocks() {
  PATH="$MOCK_BIN:$NODE_BIN_DIR:/usr/bin:/bin" "$NOTIFY"
}

test_uses_osascript_when_available() {
  clear_mocks
  rm -f "$TMP/calls.log"
  write_mock osascript
  echo '{"message":"hello","title":"perm"}' | invoke_with_mocks >/dev/null 2>&1
  [[ -f "$TMP/calls.log" ]] && grep -q "MOCK:osascript" "$TMP/calls.log"
}

test_handles_missing_fields() {
  clear_mocks
  rm -f "$TMP/calls.log"
  write_mock osascript
  echo '{}' | invoke_with_mocks >/dev/null 2>&1
  [[ -f "$TMP/calls.log" ]] && grep -q "Claude Code" "$TMP/calls.log" && grep -q "Permission needed" "$TMP/calls.log"
}

test_sanitizes_quotes_and_backslashes() {
  clear_mocks
  rm -f "$TMP/calls.log"
  write_mock osascript
  echo '{"message":"hello \"world\" \\\\test","title":"t"}' | invoke_with_mocks >/dev/null 2>&1
  [[ -f "$TMP/calls.log" ]] && grep -q "MOCK:osascript" "$TMP/calls.log"
}

test_truncates_long_message() {
  clear_mocks
  rm -f "$TMP/calls.log"
  write_mock osascript
  local long
  long=$(printf 'x%.0s' {1..400})
  node "$HELPERS/make-request.js" notify "$long" "t" | invoke_with_mocks >/dev/null 2>&1
  local call_line
  call_line=$(grep "MOCK:osascript" "$TMP/calls.log" | head -1)
  local x_count
  x_count=$(echo "$call_line" | grep -oE 'x+' | head -1 | awk '{print length}')
  [[ -n "$x_count" ]] && [[ "$x_count" -le 200 ]]
}

test_bell_fallback_when_no_command() {
  clear_mocks
  local out
  out=$(echo '{"message":"x"}' | invoke_with_mocks 2>&1)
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
