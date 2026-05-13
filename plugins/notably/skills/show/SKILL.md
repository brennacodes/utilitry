---
name: show
description: "Print the full frontmatter and body of one notably item by handle. Slash-only: runs when the user types /notably:show <handle>. Resolves archived handles. Touches last_accessed for notes."
disable-model-invocation: true
allowed-tools:
  - "Bash"
---

# /notably:show

Print a single item identified by its handle (`nt-xxxx`). If the item is archived, prepend `(archived)` to the output. If the item is a note, update its `last_accessed` to now.

## What to do

```bash
node "${CLAUDE_PLUGIN_ROOT}/lib/node/cli.mjs" show <handle>
```

If the user did not provide a handle, ask them which item to show. Print the CLI output verbatim.
