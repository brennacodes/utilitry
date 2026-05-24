#!/bin/bash
# SessionStart hook helper. Runs install.sh if ~/.permitcrab/ is missing scripts
# or if the installed VERSION does not match the plugin's VERSION.
# Silent on success.

set -euo pipefail

PLUGIN_ROOT="${CLAUDE_PLUGIN_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
DEST="$HOME/.permitcrab"

needs_install() {
  [[ ! -f "$DEST/resolve-permissions.js" ]] && return 0
  [[ ! -f "$DEST/auto-deny-dangerous.js" ]] && return 0
  [[ ! -f "$DEST/permission-notification.js" ]] && return 0
  [[ ! -f "$DEST/lib/js-yaml.js" ]] && return 0
  [[ ! -f "$DEST/lib/permissions.js" ]] && return 0
  [[ ! -f "$DEST/lib/io.js" ]] && return 0
  [[ ! -f "$DEST/VERSION" ]] && return 0

  local installed_version plugin_version
  installed_version=$(tr -d '[:space:]' < "$DEST/VERSION" 2>/dev/null || echo "")
  plugin_version=$(tr -d '[:space:]' < "$PLUGIN_ROOT/VERSION" 2>/dev/null || echo "")

  [[ -z "$installed_version" ]] && return 0
  [[ "$installed_version" != "$plugin_version" ]] && return 0

  return 1
}

if needs_install; then
  bash "$PLUGIN_ROOT/scripts/install.sh" >&2
fi

exit 0
