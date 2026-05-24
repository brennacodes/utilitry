#!/bin/bash
# Run all permitcrab test suites and return non-zero if any fail.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

failed=0
for test in "$SCRIPT_DIR"/test_*.sh; do
  bash "$test" || failed=$((failed + 1))
  echo
done

for test in "$SCRIPT_DIR"/test_*.js; do
  [[ -f "$test" ]] || continue
  node "$test" || failed=$((failed + 1))
  echo
done

if [[ $failed -eq 0 ]]; then
  echo "All test suites passed."
  exit 0
else
  echo "$failed test suite(s) failed."
  exit 1
fi
