#!/bin/bash
# Remove permitcrab's installed scripts from ~/.permitcrab/. Safe to run on a
# missing install.

set -euo pipefail

DEST="$HOME/.permitcrab"

if [[ ! -d "$DEST" ]]; then
  echo "permitcrab uninstall: nothing to remove (no $DEST)"
  exit 0
fi

SCRIPTS=(
  resolve-permissions.js
  auto-deny-dangerous.js
  permission-notification.js
  uninstall.sh
  VERSION
)

for f in "${SCRIPTS[@]}"; do
  if [[ -e "$DEST/$f" ]]; then
    rm -f "$DEST/$f"
  fi
done

rm -rf "$DEST/lib"

rmdir "$DEST" 2>/dev/null || true

echo "permitcrab uninstall: removed scripts from $DEST"
