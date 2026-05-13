---
name: reference
description: "Agent-facing read path for a notably item: write its body to stdout so other Claude work can pull in note content. Slash-only: runs when the user types /notably:reference <handle>. Updates last_accessed unconditionally."
disable-model-invocation: true
allowed-tools:
  - "Bash"
---

# /notably:reference

Write the body of a notably item to stdout. Resolves archived handles (prepends `(archived)` for clarity). Updates `last_accessed` for notes unconditionally; this side-effect is intentional and distinguishes "referenced" from "stale" in `/notably:clean`.

## Arguments

- `--with-frontmatter`: include the YAML frontmatter as well as the body.

## What to do

```bash
node "${CLAUDE_PLUGIN_ROOT}/lib/node/cli.mjs" reference <handle> [--with-frontmatter]
```

Pipe the output into your current task so the body is available as context.
