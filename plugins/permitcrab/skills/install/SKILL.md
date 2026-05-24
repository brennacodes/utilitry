---
name: install
description: "Install or reinstall permitcrab's runtime scripts to ~/.permitcrab/ so other plugins can reference them via a stable path. Use when the user asks to install, reinstall, fix, repair, or bootstrap permitcrab, or after a plugin upgrade. Idempotent. Distinct from permitcrab:setup, which declares permissions in a target SKILL.md."
allowed-tools:
  - "Bash"
permissions:
  bash:
    - "^bash \\S+/permitcrab/scripts/install\\.sh$"
---

# permitcrab:install

Installs permitcrab's runtime scripts to `~/.permitcrab/` so other plugins (and permitcrab's own SessionStart hook) can reference them via a known path.

## What gets installed

`~/.permitcrab/` contains:

- `resolve-permissions.js` -- the engine
- `auto-deny-dangerous.js` -- dangerous-command safety net
- `permission-notification.js` -- desktop notification on human prompts
- `lib/` -- shared Node modules (`js-yaml.js`, `permissions.js`, `io.js`)
- `VERSION` -- version pin used by `permitcrab:doctor`

A `security.log` may also be present once the deny script blocks anything. Leave it alone; it's not managed by install/uninstall.

## How to run

```bash
bash ${CLAUDE_PLUGIN_ROOT}/scripts/install.sh
```

The script copies, chmods, verifies each copy, and writes the `VERSION` file last so a partial install never looks healthy to `doctor`.

## When to invoke

- First-time setup of permitcrab on this machine
- After upgrading the permitcrab plugin (a SessionStart hook also runs install automatically when version drift is detected)
- When `permitcrab:doctor` reports missing or stale scripts

Re-running is safe.

## After install

Run `permitcrab:doctor` to verify the install landed cleanly. Doctor confirms script presence, version match, and hook wiring.
