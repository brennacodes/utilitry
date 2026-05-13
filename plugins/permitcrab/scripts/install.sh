#!/bin/bash
# Install permitcrab scripts to ~/.permitcrab/ so other plugins can reference
# them via a known, stable path. Idempotent.
#
# Sources from $CLAUDE_PLUGIN_ROOT (when run as a plugin) or from the script's
# own parent directory (when invoked directly).

set -euo pipefail

PLUGIN_ROOT="${CLAUDE_PLUGIN_ROOT:-$(cd "$(dirname "$0")/.." && pwd)}"
DEST="$HOME/.permitcrab"

SCRIPTS=(
  resolve-permissions.sh
  auto-deny-dangerous.sh
  permission-notification.sh
  uninstall.sh
)

if [[ ! -d "$PLUGIN_ROOT/scripts" ]]; then
  echo "permitcrab install: source scripts directory not found at $PLUGIN_ROOT/scripts" >&2
  exit 1
fi

if [[ ! -f "$PLUGIN_ROOT/VERSION" ]]; then
  echo "permitcrab install: VERSION file not found at $PLUGIN_ROOT/VERSION" >&2
  exit 1
fi

mkdir -p "$DEST"

for script in "${SCRIPTS[@]}"; do
  src="$PLUGIN_ROOT/scripts/$script"
  dst="$DEST/$script"

  if [[ ! -f "$src" ]]; then
    echo "permitcrab install: source script missing: $src" >&2
    exit 1
  fi

  cp "$src" "$dst"
  chmod +x "$dst"

  if [[ ! -x "$dst" ]]; then
    echo "permitcrab install: failed to install $script (not executable after copy)" >&2
    exit 1
  fi

  if ! cmp -s "$src" "$dst"; then
    echo "permitcrab install: copy verification failed for $script" >&2
    exit 1
  fi
done

# Write version file LAST so a partial install never looks healthy to doctor.
cp "$PLUGIN_ROOT/VERSION" "$DEST/VERSION"

echo "permitcrab install: installed $(cat "$DEST/VERSION" | tr -d '[:space:]') to $DEST"
