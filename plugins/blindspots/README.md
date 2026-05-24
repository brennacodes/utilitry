# blindspots

Capture, browse, and consume agentic "blindspots" - default tendencies that produce bad outputs in specific contexts, absent intervention. Cognitive biases, but for coding agents.

The plugin answers: *"What is this agent going to do wrong by default if I don't explicitly tell it not to?"*

## What is a blindspot

A default agentic tendency that produces a bad output in a specific context, absent intervention.

Rules out:
- Code anti-patterns. Those are properties of code; the blindspot is the agent's tendency to produce them.
- Style preferences. No default tendency, no bias.
- One-off bugs. Not generalizable defaults.

## Storage

Records live under `~/.blindspots/`:

```
~/.blindspots/
  .git/
  .gitignore
  records/
    premature-abstraction.md
    phantom-validation.md
    ...
  index.json    # slug -> { name, categories, tags, applies_when, user_intervention_required, behavior excerpt }
  tags.json     # tag -> count
```

`~/.blindspots/` is a user-global git repo. The first invocation of `/blindspots:init` creates it.

The filename slug is the canonical id.

## Record schema

YAML frontmatter (all required):

| Field                         | Type     | Notes                                                                                                                                                                                                       |
|-------------------------------|----------|-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| `name`                        | string   | Short noun phrase. The human label. Used to derive the filename.                                                                                                                                            |
| `categories`                  | string[] | Closed set, see below. A record can have multiple categories.                                                                                                                                               |
| `tags`                        | string[] | Freeform keywords.                                                                                                                                                                                          |
| `applies_when`                | string[] | Freeform contextual triggers. Freeform on purpose - no taxonomy yet.                                                                                                                                        |
| `user_intervention_required`  | boolean  | `true` means the consumer agent must surface the blindspot to the user and get explicit direction before proceeding. `false` means the consumer agent applies the mitigation silently.                     |

Body has three required sections, in this order:

1. `## Behavior` - one paragraph. Descriptive, third-person, present tense: "Agent does X when Y." Not prescriptive.
2. `## Signal` - what you observe after the fact that tells you it happened. Serves the review-agent consumer.
3. `## Mitigation` - the counter-instruction phrased as the actual prompt you would give. Serves the coding-agent consumer.

### Categories (closed set)

- `code` - writing, editing, refactoring
- `planning` - producing plans, breaking down work
- `review` - evaluating code or plans
- `debugging` - diagnosing failures
- `communication` - what the agent says to the user (summaries, completion claims, status updates)

The `code` category is what makes a record relevant in both a coding context and a review context.

### Language conventions

- `name` is a noun phrase ("anchoring on first solution"), never an imperative ("don't anchor").
- `Behavior` is descriptive ("Agent rewrites working code when asked to add a feature"), never prescriptive.
- `Mitigation` is the counter-prompt as you would say it.

### Examples in records

Zero by default. One allowed if the abstract phrasing genuinely does not land. Never two. No attachments. If a record needs an attachment to be understood, it is actually two records or it is not a blindspot.

## Example record

```markdown
---
name: premature abstraction
categories:
  - code
  - review
tags:
  - refactoring
  - DRY
applies_when:
  - second occurrence of a pattern
  - asked to add a feature near similar code
user_intervention_required: false
---

# premature abstraction

## Behavior

Agent extracts a helper, base class, or generic interface on the second occurrence of a pattern, before the third occurrence has established what the shared shape actually is.

## Signal

A new module, mixin, or "util" file appears in the diff containing code that is only called from one or two places, often with optional parameters that bridge superficially-similar use cases.

## Mitigation

Do not extract a helper or abstraction until the third occurrence. Three similar lines is better than a premature abstraction. If you find yourself adding parameters to make two cases fit, leave them as two cases.
```

## Skills

| Skill                  | Purpose                                                                                                  |
|------------------------|----------------------------------------------------------------------------------------------------------|
| `/blindspots:init`     | One-time setup of `~/.blindspots/`. Idempotent.                                                          |
| `/blindspots:capture`  | Interview + record a new blindspot. Dispatches by invocation mode.                                       |
| `/blindspots:list`     | Print a formatted list of existing blindspots, including the `user_intervention_required` flag.          |
| `/blindspots:search`   | Structured filters and full-text search across records.                                                  |
| `/blindspots:update`   | Edit fields of an existing record by slug.                                                               |
| `/blindspots:relevant` | Consumer skill. Returns full records whose tags or categories union-match any caller-supplied keyword.   |

## Modes

`/blindspots:capture` dispatches on the invocation context. Procedure for each mode lives under `skills/capture/references/`:

- `diff-mode.md`: invocation included a diff (`--diff` or a literal diff).
- `last-message-mode.md`: invocation pointed at a prior assistant message (`--last-message`).
- `free-text-mode.md`: invocation included free text describing the blindspot.
- `no-input-mode.md`: nothing was passed.

## Template

The canonical record shape lives at `skills/capture/templates/blindspot.md.template`. Capture reads the template, substitutes the collected values, and writes the result to `~/.blindspots/records/<slug>.md`.

## Hooks

A `PostToolUse` hook (`hooks/rebuild-on-record-write.js`) matches `Write` and `Edit` calls. When the targeted path is a `.md` file under `~/.blindspots/records/`, it rebuilds `index.json` and `tags.json`. Edits to records that bypass the hook (raw fs writes from a script) should call `rebuildAll` themselves. The standalone `scripts/rebuild-index.js` and `scripts/rebuild-tags.js` remain available for manual use.

## Consumer model

`/blindspots:relevant` is agent-facing. The caller picks keywords describing the current context (its task, the diff under review, the plan being drafted) and passes them as `--keyword` flags. The script returns full record bodies for every record whose tags or categories union-match any keyword. The consumer reads each record's `Behavior` to understand the tendency, treats each `Mitigation` as a counter-instruction, and surfaces records with `user_intervention_required: true` to the user before proceeding.

`/blindspots:search` is user-facing. It keeps AND-filter semantics across `--category`, `--tag`, `--applies-when`, and `--text`, and returns metadata plus paths.

A `UserPromptSubmit` hook that surfaces relevant blindspots automatically is a possible future delivery mechanism, but is deferred until the seed set is large enough to evaluate signal-to-noise.

## Tests

```bash
node plugins/blindspots/tests/run-all.js
```

Each test file can also be run directly with `node plugins/blindspots/tests/test_<name>.js`. Tests use temporary directories under `$TMPDIR`; no `~/.blindspots/` is touched.
