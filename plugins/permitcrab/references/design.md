# Permitcrab Design

Design rationale for the implemented architecture. For usage, see `README.md`.

## The core problem

Claude Code plugins reference their own scripts in `hooks.json` via `${CLAUDE_PLUGIN_ROOT}`, which resolves to the plugin that registered the hook. If permitcrab is a separate plugin, other plugins can't use `${CLAUDE_PLUGIN_ROOT}` to find permitcrab's resolver -- that variable would point to themselves.

permitcrab solves this by installing its runtime scripts to a known, stable path (`~/.permitcrab/`) and exposing a plugin-level hook that fires session-wide for every skill.

## Architecture

```
permitcrab/
├── .claude-plugin/plugin.json
├── README.md
├── VERSION                                # Single source of truth for install-time drift detection
├── hooks/hooks.json                       # Plugin-level hooks (SessionStart, PreToolUse, PermissionRequest, Notification)
├── scripts/
│   ├── resolve-permissions.js             # The engine
│   ├── auto-deny-dangerous.js             # Dangerous-command safety net
│   ├── permission-notification.js
│   ├── install.sh                         # Copies scripts and lib/ to ~/.permitcrab/
│   ├── uninstall.sh                       # Removes scripts and lib/ from ~/.permitcrab/
│   ├── ensure-installed.sh                # SessionStart helper; reinstalls on version drift
│   └── lib/
│       ├── js-yaml.js                     # Vendored YAML parser
│       ├── permissions.js                 # YAML loading, glob compilation, evaluate, safety rules
│       ├── io.js                          # stdin parsing, hook response emit, security log
│       └── README.md
├── skills/
│   ├── install/SKILL.md
│   ├── uninstall/SKILL.md
│   ├── setup/SKILL.md
│   ├── setup-test/SKILL.md
│   ├── audit/SKILL.md
│   └── doctor/SKILL.md
├── references/
│   └── permission-anti-patterns.md
└── tests/
```

### Why Node only

Claude Code already requires Node, so Node is guaranteed to be present on every host that runs the plugin. Python 3 and `jq` were soft assumptions in earlier versions; standardizing on Node removes that assumption gap, lets the resolver and helpers share a single parsing and matching module (`scripts/lib/permissions.js`), and keeps the dependency surface to one vendored file (`scripts/lib/js-yaml.js`). The plugin therefore runs offline, with no `npm install` step and no writes under `~/.npm/`.

### Install path

`~/.permitcrab/` -- outside `.claude/` so the install isn't coupled to Claude Code's internal directory structure. Contains the runtime scripts plus a `VERSION` file used by `doctor` and `ensure-installed.sh`.

## Hook strategy

permitcrab's `hooks/hooks.json` declares hooks at the plugin level, which fire session-wide:

- **SessionStart**: runs `ensure-installed.sh`, which calls `install.sh` if `~/.permitcrab/` is missing or its `VERSION` does not match the plugin's `VERSION`. Self-repairs on plugin upgrade.
- **PreToolUse:Bash**: runs `auto-deny-dangerous.js`. Global safety net for destructive commands; fires regardless of any skill's whitelist.
- **PermissionRequest:Bash|Read|Write|Edit**: runs `~/.permitcrab/resolve-permissions.js` with `${CLAUDE_SKILL_DIR:-}`. The resolver reads `${CLAUDE_SKILL_DIR}/SKILL.md` for the active skill, parses its `permissions:` block, and auto-approves matching tool calls. When no skill is active or no `permissions:` block exists, the request falls through to the normal Claude Code permission flow.
- **Notification:permission_prompt**: runs `~/.permitcrab/permission-notification.js`. Fires only when `PermissionRequest` hooks did not auto-resolve -- i.e. when a human actually needs to respond. This avoids notification noise from auto-approved/denied requests.

Each `.js` entrypoint resolves its sibling `lib/` via `__dirname`, so the same code works whether the script runs from the plugin tree (under `${CLAUDE_PLUGIN_ROOT}`) or from the post-install copy under `~/.permitcrab/`. Both locations contain identical `lib/` directories; `install.sh` is the only thing that updates the post-install copy.

Because the `PermissionRequest` hook is plugin-level rather than per-skill, no other plugin needs to wire hooks into its own SKILL.md files. They only need to declare a `permissions:` block.

## How each skill works

### permitcrab:install

Wraps `scripts/install.sh`, which copies the four runtime files (`resolve-permissions.js`, `auto-deny-dangerous.js`, `permission-notification.js`, `uninstall.sh`), the shared `lib/` directory, and `VERSION` to `~/.permitcrab/`. It chmods the three `.js` entrypoints executable, verifies each copy, removes any stale pre-0.2.0 `.sh` entrypoints from `$DEST`, and writes `VERSION` last so a partial install never looks healthy to `doctor`. Idempotent.

### permitcrab:uninstall

Wraps `scripts/uninstall.sh`, which removes the runtime scripts (including itself), the `lib/` directory, and `VERSION` from `~/.permitcrab/`, then removes the directory if empty. Preserves `security.log` if present.

### permitcrab:setup

Agent-driven surgical edits to a target SKILL.md's `permissions:` block. Reads the skill body, infers what's needed, proposes patterns, confirms via `AskUserQuestion`, then applies the edit with `Edit`. Does not inject `hooks:` into target SKILL.md files -- permitcrab's plugin-level hook already covers them.

### permitcrab:audit

Reads `permissions:` blocks across a skill, plugin, or workspace (scope inferred from CWD and args) and flags anti-patterns per `references/permission-anti-patterns.md`. Reports overly broad, unnecessary, or correct verdicts. Offers to invoke `permitcrab:setup` to apply fixes.

### permitcrab:doctor

Read-only health check: scripts present at `~/.permitcrab/`, version match between installed and plugin source, hooks wired correctly in this plugin's `hooks.json`, no other plugin references the old per-plugin path, no malformed `permissions:` blocks in workspace SKILL.md files. Reports issues but does not fix them.

## The `permissions:` frontmatter convention

This is permitcrab's own convention, not a Claude Code construct. The official frontmatter spec lists `allowed-tools` but not `permissions:`. permitcrab's resolver reads the convention from `${CLAUDE_SKILL_DIR}/SKILL.md` at runtime. Claude Code itself ignores unrecognized frontmatter keys, so the field is inert except for permitcrab's resolver.

Shape:

```yaml
permissions:
  bash:
    - "<extended-regex pattern>"
  paths:
    - pattern: "<glob>"
      access: read | write | both
```

## Compaction stance

permitcrab ships no `PreCompact` hook and no `TodoWrite` ceremony in its skills, by choice:

- The resolver, deny script, and notification script are all single-call hook handlers. They have no multi-step state.
- `install` and `uninstall` are wrappers around idempotent shell scripts. Compaction mid-install means re-run; the `VERSION` file is written last so partial installs don't look healthy to doctor.
- `audit` and `doctor` are read-only and report-only.
- `setup` performs one atomic `Edit` on one file, optionally writing a `.bak` first. Compaction either before or after the edit is safe; the user re-runs setup if needed. See the "Compaction safety" section in `skills/setup/SKILL.md`.

If a future skill genuinely needs session-spanning state (e.g. a multi-file migration), it should add its own checkpoint file and PreCompact handling at that time. Adding ceremony pre-emptively would be over-engineering for the current scope.

## Engine safety rules

The resolver enforces floor protections independent of declared patterns:

- Commands containing shell chaining operators (`;`, `&`, `|`, backticks, `$()`, redirects, embedded newlines) are denied with a message asking the caller to split into separate Bash tool calls.
- `find` with `-exec`, `-execdir`, `-delete`, or `-ok` is denied.
- File paths containing shell operators or null bytes are denied.
- Bash patterns with no literal characters (only regex metacharacters) are skipped.

These run before any whitelist match. Anything that gets past them must still match a declared pattern to be auto-approved.
