---
name: audit
description: "Review permitcrab permissions: blocks for anti-patterns - overly broad regexes, missing anchors, permissions declared but no body step requires them. Use when the user asks to audit, lint, or validate permissions, review a skill's permissions block, or check a plugin for over-permissioned or unnecessary permission declarations."
allowed-tools:
  - "Read"
  - "Grep"
permissions:
  paths:
    - pattern: "**/SKILL.md"
      access: read
    - pattern: "**/permitcrab/references/permission-anti-patterns.md"
      access: read
---

# permitcrab:audit

Reviews `permissions:` blocks in one or more SKILL.md files against the rules in `references/permission-anti-patterns.md`. Returns a verdict per pattern: correct, overly broad, or unnecessary.

## Scope detection

Scope follows the working directory and any args:

- **From a skill directory** (contains `SKILL.md`): audit that skill only.
- **From a plugin root** (contains `.claude-plugin/plugin.json` and `skills/`): audit every skill in the plugin.
- **With an explicit path arg**: audit that path. If it's a directory, audit every `SKILL.md` underneath it. If it's a file, audit that file.
- **Anywhere else**: ask the user what to audit.

## Process

For each target SKILL.md:

### 1. Read the full skill body

The body is the only evidence for what permissions are appropriate. Read it before evaluating any pattern.

### 2. Parse the `permissions:` block

Extract `bash` patterns and `paths` entries. If the block is malformed (won't parse), report the parse error and stop on that file.

### 3. Evaluate each pattern

Per `references/permission-anti-patterns.md`:

- For each Bash pattern: find the specific step in the skill body that requires it. If none, verdict is **unnecessary**. If found, check whether the pattern is narrowly anchored to that step or matches a broader command family. Patterns with no literal characters (only regex metacharacters) are auto-flagged as **overly broad** -- permitcrab's resolver already rejects them at runtime, but they should be removed.
- For each path pattern: find the read/write the skill performs. Check the glob actually matches that file and not a broader tree. Check `access` matches the operation (don't grant `both` when only `read` is needed).

### 4. Report

Per file, output a table or list:

```
<skill-path>
  bash:
    ^git status$           -> correct
    ^git checkout          -> overly broad (matches checkout of any branch/file)
  paths:
    .claude/local/**       -> overly broad (skill writes one specific file)
```

End with a summary: counts per verdict, and a note on any files that had no `permissions:` block (which may be intentional or may indicate the skill is missing a declaration).

### 5. Offer to fix

For each item flagged overly-broad or unnecessary, offer to invoke `permitcrab:setup` on that file to apply the recommended change. Do not edit anything without explicit user confirmation.

## What audit does NOT check

- Whether `allowed-tools` matches the `permissions:` block. That's user-managed.
- Whether the skill's hook wiring is correct. That's `permitcrab:doctor`'s job.
- Whether the patterns are *syntactically* valid regex. permitcrab's resolver tolerates invalid regex (skips them); audit reports them but doesn't fail on them.
