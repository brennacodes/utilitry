#!/bin/bash
# launchd-wrapper.sh <handle>
#
# Invoked by per-reminder launchd jobs. Delegates to `node cli.mjs fire`,
# which both displays the macOS notification (via osascript) and records
# the fire event.

set -uo pipefail

HANDLE="${1:-}"

if [[ -z "$HANDLE" ]]; then
  exit 0
fi

export CLAUDE_PLUGIN_ROOT="${CLAUDE_PLUGIN_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
CLI="$CLAUDE_PLUGIN_ROOT/lib/node/cli.mjs"

node "$CLI" fire "$HANDLE" os --notify || true
