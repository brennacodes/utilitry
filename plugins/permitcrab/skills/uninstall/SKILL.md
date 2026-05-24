---
name: uninstall
description: "Remove permitcrab's runtime scripts from ~/.permitcrab/. Use when the user asks to uninstall, remove, or clean up permitcrab. Does not remove the plugin itself; uninstall that via your plugin manager. Preserves ~/.permitcrab/security.log if present."
allowed-tools:
  - "Bash"
permissions:
  bash:
    - "^bash \\S+/permitcrab/scripts/uninstall\\.sh$"
---

# permitcrab:uninstall

Removes permitcrab's installed runtime scripts from `~/.permitcrab/`. Does not uninstall the plugin itself.

## What gets removed

- `~/.permitcrab/resolve-permissions.js`
- `~/.permitcrab/auto-deny-dangerous.js`
- `~/.permitcrab/permission-notification.js`
- `~/.permitcrab/uninstall.sh`
- `~/.permitcrab/lib/`
- `~/.permitcrab/VERSION`
- `~/.permitcrab/` itself, only if empty after the above are removed

## What stays

- `~/.permitcrab/security.log` if present (preserved for forensic review)
- The permitcrab plugin itself (uninstall that via your plugin manager)

## How to run

```bash
bash ${CLAUDE_PLUGIN_ROOT}/scripts/uninstall.sh
```

The plugin's SessionStart hook will re-install on the next session unless the plugin is also uninstalled. To fully remove permitcrab, run this skill and then uninstall the plugin.
