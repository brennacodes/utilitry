---
name: clean
description: "Run the notably cleanup pass: hard-delete done todos older than clean.done_todo_age_days, interactively triage inactive reminders, and interactively triage stale non-permanent notes. Slash-only: runs when the user types /notably:clean."
disable-model-invocation: true
allowed-tools:
  - "Bash"
---

# /notably:clean

Three passes, in order:

1. **Done todos**: any todo with `status: done` whose `created` is older than `clean.done_todo_age_days` (default 7) is hard-deleted with no per-item prompt.
2. **Inactive reminders**: for each `status: inactive` reminder, interactively triage via `AskUserQuestion`. Choices: keep, archive (move to `~/.notably/archive/reminders/` and tear down any remaining `os` or `schedule` entries), delete (same teardown).
3. **Stale notes**: for each non-permanent note whose `last_accessed` is older than `clean.note_stale_days` (default 90), interactively triage. Choices: keep, archive, delete, mark permanent. If `last_accessed` is missing on a hand-edited note, `created` is used instead.

## What to do

1. Confirm at the top of the run: "Run /notably:clean? This will delete done todos older than N days and walk you through inactive reminders and stale notes." Wait for explicit "yes" before proceeding.
2. Run the bulk-delete + scan pass:

```bash
node "${CLAUDE_PLUGIN_ROOT}/lib/node/cli.mjs" clean-scan
```

This emits a JSON object with three keys: `deleted_done_todos` (array of handles deleted automatically), `inactive_reminders` (array of records to triage), `stale_notes` (array of records to triage).

3. For each record in `inactive_reminders`, ask the user via `AskUserQuestion` with choices: keep / archive / delete. Then apply:

```bash
node "${CLAUDE_PLUGIN_ROOT}/lib/node/cli.mjs" clean-apply <handle> <keep|archive|delete>
```

4. For each record in `stale_notes`, ask the user with choices: keep / archive / delete / mark_permanent. Apply via the same `clean-apply` subcommand.

5. Report a final summary: N todos deleted, N reminders archived/deleted/kept, N notes archived/deleted/marked permanent.

The split between `clean-scan` and `clean-apply` lets you drive `AskUserQuestion` interactively from this skill while keeping the CLI itself non-interactive.
