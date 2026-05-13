---
name: list
description: "List notably items with optional filters. Slash-only: runs when the user types /notably:list. Default view shows open todos and active reminders, ordered by priority then due date, excluding archived items."
disable-model-invocation: true
allowed-tools:
  - "Bash"
---

# /notably:list

List items in `~/.notably/`. Without flags: shows live, actionable items (open todos and active reminders), priority-then-due ordered.

## Arguments

- `--type <todo|reminder|note>`
- `--status <open|done|active|inactive|snoozed>`
- `--scope <name>`: filter to items whose scope contains this value.
- `--tag <name>`: filter to items whose tags contains this value.
- `--priority <urgent|high|medium|low>`
- `--due-before <ISO 8601>`: items whose due is strictly earlier than this.
- `--due-after <ISO 8601>`: items whose due is strictly later than this.
- `--include-archived`: also include items under `~/.notably/archive/`.

## What to do

Invoke the CLI:

```bash
node "${CLAUDE_PLUGIN_ROOT}/lib/node/cli.mjs" list <flags>
```

Print the output verbatim.
