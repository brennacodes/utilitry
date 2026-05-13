---
name: edit
description: "Open a notably item in $EDITOR. On editor exit, runs the post-edit reconciliation pass: if a reminder's due/fire_via/recurrence/status/dismiss_on_fire changed, the os and schedule fire-via mechanisms are torn down or regenerated to match. Slash-only: runs when the user types /notably:edit <handle>."
disable-model-invocation: true
allowed-tools:
  - "Bash"
---

# /notably:edit

Open the item file in `$EDITOR` (or `$VISUAL`, falling back to `vi`). When the editor exits:

1. The file is re-read. Malformed YAML is reported (the user can reopen and fix).
2. If the item was a snoozed reminder, snooze is cancelled (status flips to `active`, `wake_at` is cleared); any user-authored `status` or `wake_at` in the edited file is overwritten.
3. If reminder fields changed (`due`, `fire_via`, `recurrence`, `status`, `dismiss_on_fire`):
   - Each fire mechanism removed from `fire_via` is torn down.
   - Each fire mechanism still in `fire_via` is regenerated against the new frontmatter (plist rewritten, schedule entry re-registered).
4. For notes, `last_accessed` is updated.

Archived items can be edited (the file is rewritten in place) but no fire mechanisms are regenerated.

## What to do

```bash
node "${CLAUDE_PLUGIN_ROOT}/lib/node/cli.mjs" edit <handle>
```
