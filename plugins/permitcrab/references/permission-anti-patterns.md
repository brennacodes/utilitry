# Permission Anti-Patterns

How to evaluate a skill's `permissions:` block.

## The audit process

**Read the skill body first. Then evaluate each permission against what the body actually instructs.**

Contextual appropriateness is determined by the skill's *contents*, not its name. A skill named "begin-work" that approves `^git checkout` looks reasonable until you read the body and find no step that requires checking out arbitrary branches. The name is not evidence. Only the body is evidence.

For each permission, find the exact step in the skill body that requires it. If no step maps to it, the permission should not exist. If a step does map to it, verify the pattern is scoped to exactly what that step does, not the broader command family.

## Permission form

permitcrab reads two keys from a skill's frontmatter:

- `permissions.bash`: list of extended-regex patterns matched against the full Bash command
- `permissions.paths`: list of `{pattern, access}` entries matched against canonical file paths

A skill can declare either, both, or neither. Whatever permitcrab does not auto-approve falls through to the normal Claude Code permission flow.

## Bash patterns

The core question: could this pattern match commands unrelated to what the skill body actually instructs?

**Red flags:**

- Pattern matches an entire command family with no constraint on what it operates on: `^git checkout`, `^git branch`, `^python3`
- The only argument constraint is a wildcard: `^cat .*` permits reading any file that happens to match
- Open-ended partial patterns: `^python3 -c "` looks constrained but approves arbitrary code after the quote
- Mutating operations (git, file writes) with no constraint on the target
- Patterns with no literal characters (only regex metacharacters): permitcrab rejects these as trivially permissive

**The bar:** the pattern should be narrow enough that a reviewer can immediately identify which specific step in the skill body requires it, and confirm the pattern will not silently approve the same command operating on targets outside the skill's scope.

## Path patterns

The core question: does the glob match only the files the skill body actually reads or writes?

**Red flags:**

- `**` at the end of a path when the skill's actual target has a predictable name or structure: `.claude/local/**` when the skill writes one specific file
- `access: both` on a directory glob when the skill only reads, or only writes to a subset
- A path permission that would apply equally across many different files or directories

**The bar:** the narrowest glob that covers exactly what the skill touches. If the skill writes `reviews/TIMESTAMP.md`, the pattern should reflect the directory and optionally the file naming convention, not the entire tree above it.

## Verdict criteria

- **Correct**: a pattern that maps to one specific operation in the skill body, constrained to what that operation actually touches.
- **Overly broad**: a pattern that would silently approve the same command or path access beyond the skill's scope, even if it looks contextually appropriate given the skill's name.
- **Unnecessary**: a permission declared but not required by any explicit step in the skill body. Either Claude's own tool use covers it and the permission is redundant, or the operation should fall through as a legitimate permission request.

## Examples

| Pattern | Verdict | Why |
|---|---|---|
| `^git checkout` | Overly broad | Approves checkout of any branch, file, or ref |
| `^git branch` | Overly broad | Approves create, delete (`-D`), rename (`-m`) of any branch |
| `^python3 -c "` | Overly broad | Open-ended: approves any code after the quote |
| `^git log` | Overly broad | Approves any log format, including ones that expose sensitive history |
| `.claude/local/**` + `access: both` | Overly broad | Full read/write to entire local config tree |
| `^git status$` | Correct | `$` anchors to exactly this command, no arguments |
| `^git fetch origin$` | Correct | Constrained to one specific remote |
| `^python3 scripts/build-report.py$` | Correct | One specific script |

## Engine safety rules

permitcrab's resolver enforces a few rules independent of the patterns declared:

- Commands containing shell chaining operators (`;`, `&`, `|`, backticks, `$()`, redirects) are **denied** with a message asking the caller to split into separate tool calls.
- `find` with `-exec`, `-execdir`, `-delete`, or `-ok` is **denied**.
- File paths containing shell operators or null bytes are **denied**.
- A `bash` pattern with no literal characters (only regex metacharacters) is **skipped**, not approved.

These are floor protections. Anything that gets past them still has to match a declared pattern to be auto-approved.
