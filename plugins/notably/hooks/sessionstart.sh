#!/bin/bash
# SessionStart hook: emit the notably-surface block to stdout if there is
# anything to surface. Silent on empty.

set -uo pipefail

CLI="${CLAUDE_PLUGIN_ROOT}/lib/node/cli.mjs"
if [[ ! -f "$CLI" ]]; then
  exit 0
fi

# Be resilient: a failure here should never abort session startup.
node "$CLI" surface 2>/dev/null || true
