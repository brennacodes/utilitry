---
name: remind
description: "Create a notably reminder that fires at a due date via SessionStart, scheduled remote agent, or local macOS notification. Slash-only: runs when the user types /notably:remind. Requires --due."
disable-model-invocation: true
allowed-tools:
  - "Bash"
---

# /notably:remind

Create a reminder under `~/.notably/reminders/`. Reminders have a required `due` and one or more fire mechanisms (`sessionstart`, `schedule`, `os`). The chosen mechanisms install themselves on creation:

- `sessionstart`: stored in frontmatter only; surfaced by the SessionStart hook.
- `schedule`: a registration record is written to `~/.notably/schedule-registry.json`. **You must follow up the CLI call with `/schedule:create`** so the actual cron entry exists; the registry alone does not fire anything. The recommended schedule command is `claude /notably:fire-schedule <handle>` to run at the reminder's `due` (and at the recurrence cadence when applicable).
- `os`: a launchd plist is written to `~/.notably/launchd/<handle>.plist` and symlinked into `~/Library/LaunchAgents/`, then loaded via `launchctl`.

## Arguments

Recognized flags:

- `--due <ISO 8601 timestamp>`: REQUIRED.
- `--scope <name>` (repeatable): conventional `<bucket>:<name>` scope tag.
- `--tag <name>` (repeatable): free-form keyword tag.
- `--priority <urgent|high|medium|low>`: defaults to `defaults.priority`.
- `--fire-via <list>`: comma-separated subset of `sessionstart,schedule,os`. Defaults to `fire_via_defaults.reminder` from `config.yaml`.
- `--recurrence <daily|weekly|weekdays|monthly>`: optional. On fire, the reminder advances `due` to the next occurrence and stays `active`.
- `--dismiss-on-fire`: when set, the reminder flips to `inactive` after a successful (non-recurring) fire.

## What to do

Invoke the CLI:

```bash
node "${CLAUDE_PLUGIN_ROOT}/lib/node/cli.mjs" remind <body and flags>
```

Pass the user's body and flags verbatim. If the user did not provide `--due`, ask them for one before invoking. Print the CLI stdout to the conversation.

## Examples

```
/notably:remind Call the vet about Pip --due 2026-05-15T09:00:00Z --priority high --fire-via sessionstart,os
/notably:remind Pay rent --due 2026-06-01T09:00:00Z --priority urgent --fire-via os --recurrence monthly
/notably:remind Standup --due 2026-05-12T09:30:00Z --fire-via os --recurrence weekdays
```
