---
name: todo
description: "Create a notably todo. Slash-only: runs when the user types /notably:todo. Captures a single open todo with optional scope, tag, priority, due date, and blocked-by handles."
disable-model-invocation: true
allowed-tools:
  - "Bash"
---

# /notably:todo

Create a todo item under `~/.notably/todos/`. Items are markdown files with YAML frontmatter; the slug is derived from the body. A unique handle (form `nt-<4 char>`) is minted on creation and returned.

## Arguments

The text passed to the skill is the todo body. Recognized flags (parsed by the underlying CLI):

- `--scope <name>` (repeatable): a free-form scope tag, conventionally `<bucket>:<name>` (e.g. `personal`, `project:utilitry`). Defaults to `defaults.scope` from `~/.notably/config.yaml` when omitted.
- `--tag <name>` (repeatable): free-form kebab-case keyword tag.
- `--priority <urgent|high|medium|low>`: defaults to `defaults.priority` from `config.yaml`.
- `--due <ISO 8601 timestamp>`: optional due date.
- `--blocked-by <handle>` (repeatable): handles of items that must be done first. Each must resolve.

## What to do

Invoke the CLI:

```bash
node "${CLAUDE_PLUGIN_ROOT}/lib/node/cli.mjs" todo <body and flags>
```

Pass the user's body verbatim as positionals, and any user-provided flags. Do not invent flags. If the user did not provide a body, ask them for one before invoking the CLI. Print the CLI's stdout to the conversation so the user can see the handle.

## Examples

```
/notably:todo Fix the foo handler --priority high --scope project:utilitry --tag bug
/notably:todo Write release notes --priority medium --scope project:utilitry
/notably:todo Email the contractor --due 2026-05-15T17:00:00Z --blocked-by nt-a3f9
```
