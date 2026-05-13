---
name: note
description: "Capture a notably note. Slash-only: runs when the user types /notably:note. Notes are markdown items that can later be referenced from other Claude work via /notably:reference."
disable-model-invocation: true
allowed-tools:
  - "Bash"
---

# /notably:note

Create a note under `~/.notably/notes/`. Notes have a `last_accessed` field that is touched on every read, which `/notably:clean` uses to find stale notes for cleanup. Notes marked `--permanent` are exempt from cleanup forever.

## Arguments

- `--scope <name>` (repeatable): conventional `<bucket>:<name>` scope tag.
- `--tag <name>` (repeatable): free-form keyword tag.
- `--priority <urgent|high|medium|low>`: defaults to `defaults.priority`.
- `--permanent`: mark the note exempt from `/notably:clean` triage.

## What to do

Invoke the CLI:

```bash
node "${CLAUDE_PLUGIN_ROOT}/lib/node/cli.mjs" note <body and flags>
```

Pass the user's body and flags verbatim. Print the CLI's stdout.

## Examples

```
/notably:note Spec for the bar parser --tag spec --permanent
/notably:note Quick thought about handler refactor --scope project:utilitry --tag refactor
```
