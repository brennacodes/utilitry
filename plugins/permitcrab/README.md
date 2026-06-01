# permitcrab

A whitelist-based permission system for Claude Code skills.

## What it does

Claude Code asks for permission before running tool calls (Bash commands, file reads/writes/edits). For routine operations a skill does every time, this gets noisy. permitcrab lets a skill declare what it's allowed to do in its `SKILL.md` frontmatter, and auto-approves matching tool calls. Anything not whitelisted falls through to the normal Claude Code permission flow.

It also ships a dangerous-command safety net that denies things like `rm -rf /`, `git push --force main`, and `curl ... | bash` regardless of any whitelist, and a desktop notification when human input is actually needed.

## Why a separate plugin

Hook commands in a plugin's `hooks.json` reference scripts via `${CLAUDE_PLUGIN_ROOT}`, which resolves to the plugin that registered the hook. That means other plugins can't reuse a permission resolver via `${CLAUDE_PLUGIN_ROOT}` -- it would resolve to themselves. permitcrab solves this by installing its scripts to a known, stable path (`~/.permitcrab/`) and exposing a plugin-level `PermissionRequest` hook that fires session-wide for every skill.

## Install

Install permitcrab as a Claude Code plugin from the utilitry marketplace. On first session start, permitcrab automatically copies its scripts to `~/.permitcrab/`. You can also run the install skill manually:

```
/permitcrab:install
```

The install is idempotent; re-run it any time. Plugin upgrades trigger an automatic reinstall via the SessionStart hook.

## How to use it

### Declare permissions in a skill

Add a `permissions:` block to the skill's `SKILL.md` frontmatter:

```yaml
---
name: my-skill
description: "..."
allowed-tools:
  - "Bash"
  - "Read"
permissions:
  bash:
    - "^git status$"
    - "^git log --oneline -[0-9]+$"
  paths:
    - pattern: ".claude/local/plans/*.md"
      access: both
    - pattern: ".claude/*/config.json"
      access: read
---
```

- `bash`: extended-regex patterns matched against the full Bash command. Anchor with `^` and `$` whenever you can.
- `paths`: glob patterns matched against canonical file paths. `access` is `read`, `write`, or `both`.

When a tool call matches a declared pattern, permitcrab auto-approves it. When it doesn't, the request falls through to normal Claude Code handling (you get prompted, or your own `allowed-tools` / settings take over).

You can use `/permitcrab:setup` to add a permissions block to an existing skill -- it reads the skill body, proposes patterns that match what the body actually does, and asks you to confirm before writing.

### Engine safety rules

permitcrab enforces a few rules regardless of what you declare:

- Commands with shell chaining operators (`;`, `&`, `|`, backticks, `$()`, redirects) are denied with a message asking the caller to split into separate tool calls.
- `find` with `-exec`, `-execdir`, `-delete`, or `-ok` is denied.
- File paths containing shell operators or null bytes are denied.
- Bash patterns with no literal characters (only regex metacharacters) are ignored, not approved.

These are floor protections. Anything that gets past them still has to match a declared pattern to be auto-approved.

### The dangerous-command deny list

permitcrab's `PreToolUse` hook auto-denies a fixed list of dangerous Bash commands -- destructive `rm`, disk wipes, fork bombs, `chmod -R 777 /`, force-pushing to main/master, `DROP DATABASE`, `curl | bash`, etc. This fires regardless of any skill's whitelist.

The full pattern list lives in `scripts/auto-deny-dangerous.js`.

### Desktop notifications

When a `PermissionRequest` hook does NOT auto-resolve a request -- i.e. when Claude Code is about to prompt the user for input -- permitcrab fires a desktop notification (macOS `osascript`, Linux `notify-send`, Windows balloon tip, or terminal bell as a fallback). Auto-approved and auto-denied requests don't produce notifications.

## Skills

- `/permitcrab:install` -- copy scripts to `~/.permitcrab/`. Idempotent.
- `/permitcrab:uninstall` -- remove scripts from `~/.permitcrab/`.
- `/permitcrab:setup` -- add or update a `permissions:` block in a target SKILL.md. Agent-driven; reads the skill body, proposes narrow patterns, confirms before editing.
- `/permitcrab:audit` -- review one or many `permissions:` blocks against the anti-patterns reference. Reports overly broad, unnecessary, or correct verdicts.
- `/permitcrab:doctor` -- read-only health check (scripts present, version match, hooks wired correctly).

## How patterns are evaluated

When Claude Code is about to run a tool call, permitcrab's resolver:

1. Reads `transcript_path` and `tool_use_id` from the hook's stdin payload, walks the session transcript JSONL backward to find the assistant entry that emitted that tool_use, and reads its `attributionSkill` field. If the entry has no `attributionSkill` (the call did not originate from a skill), the resolver does nothing -- the request falls through to normal handling.
2. Resolves the skill name to a SKILL.md path: plugin-namespaced names (`plugin:skill`) read `~/.claude/plugins/installed_plugins.json`; unnamespaced names check the project's `.claude/skills/<name>/SKILL.md` then `~/.claude/skills/<name>/SKILL.md`. Any failure falls through silently.
3. Parses the `permissions:` block on that SKILL.md.
4. For Bash, checks the command against the safety rules above, then against each declared regex pattern. First match wins; the request is approved.
5. For Read/Write/Edit, canonicalizes the file path, then checks each declared glob (with appropriate `access`). First match wins.
6. If nothing matches, the request falls through.

See `references/permission-anti-patterns.md` for guidance on writing good patterns.

## Uninstall

Run the uninstall skill:

```
/permitcrab:uninstall
```

That removes everything from `~/.permitcrab/`. The plugin itself remains installed; remove it via your plugin manager. The plugin's SessionStart hook will reinstall on the next session if the plugin is still installed.

## Requirements

- Node.js 18 or newer (Claude Code already requires Node, so this is implicit on any machine running the plugin). No other runtime dependencies; `js-yaml` is vendored under `scripts/lib/`.

## Files

```
permitcrab/
├── .claude-plugin/plugin.json
├── README.md
├── VERSION
├── hooks/hooks.json                  # Plugin-level hooks (SessionStart, PreToolUse, PermissionRequest, Notification)
├── scripts/
│   ├── resolve-permissions.js        # The engine; reads SKILL.md permissions blocks
│   ├── auto-deny-dangerous.js        # Dangerous-command safety net
│   ├── permission-notification.js
│   ├── install.sh                    # Copies scripts and lib/ to ~/.permitcrab/
│   ├── uninstall.sh                  # Removes scripts and lib/ from ~/.permitcrab/
│   ├── ensure-installed.sh           # SessionStart helper; runs install on drift
│   └── lib/
│       ├── js-yaml.js                # Vendored YAML parser
│       ├── permissions.js            # Shared YAML/glob/safety logic
│       ├── io.js                     # stdin parsing, hook response
│       └── README.md
├── skills/
│   ├── install/SKILL.md
│   ├── uninstall/SKILL.md
│   ├── setup/SKILL.md
│   ├── setup-test/SKILL.md
│   ├── audit/SKILL.md
│   └── doctor/SKILL.md
├── references/
│   ├── design.md                     # Architecture and rationale
│   └── permission-anti-patterns.md
└── tests/                            # Bash and Node tests for the scripts
    ├── run_all.sh
    ├── test_install.sh
    ├── test_resolve_permissions.sh
    ├── test_auto_deny_dangerous.sh
    ├── test_permission_notification.sh
    ├── test_setup_test_scripts.sh
    ├── test_validate_frontmatter.sh
    ├── test_lib_permissions.js
    └── lib/                          # Small JS helpers used by the bash tests
```

## Origin

The resolver, dangerous-deny patterns, and notification script were originally developed in the `app-dev` plugin in the SOFware sof-market marketplace. permitcrab extracts them into a standalone, reusable plugin with a stable install path so other plugins can share a single resolver.
