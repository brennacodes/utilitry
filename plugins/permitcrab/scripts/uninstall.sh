#!/bin/bash
# Remove permitcrab's installed scripts from ~/.permitcrab/. Safe to run on a
# missing install. Leaves the security.log in place.

set -euo pipefail

DEST="$HOME/.permitcrab"

if [[ ! -d "$DEST" ]]; then
  echo "permitcrab uninstall: nothing to remove (no $DEST)"
  exit 0
fi

SCRIPTS=(
  resolve-permissions.sh
  auto-deny-dangerous.sh
  permission-notification.sh
  uninstall.sh
  VERSION
)

for f in "${SCRIPTS[@]}"; do
  if [[ -e "$DEST/$f" ]]; then
    rm -f "$DEST/$f"
  fi
done

# Remove the directory only if empty; preserve security.log if present.
rmdir "$DEST" 2>/dev/null || true

echo "permitcrab uninstall: removed scripts from $DEST"
