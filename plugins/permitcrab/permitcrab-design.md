# Permitcrab

Permitcrab is a plugin for Claude Code that provides a whitelist-based permission system for skills. It allows users to define permissions for skills and control what actions they can take without needing to explicitly grant them each time a command or action is executed.

## Architecture

```
permitcrab/                         # The plugin repo/marketplace
├── .claude-plugin/
│   └── plugin.json
├── hooks/
│   └── hooks.json                  # Global hooks (auto-deny, auto-approve, notification)
├── scripts/
│   ├── resolve-permissions.sh      # The engine
│   ├── auto-deny-dangerous.sh      # Global deny patterns
│   ├── auto-approve-safe.sh        # Global approve patterns
│   ├── permission-notification.sh
│   └── install.sh                  # Copies scripts to ~/.permitcrab/
├── skills/
│   ├── install/                    # Installs scripts to known location
│   │   └── SKILL.md
│   ├── setup/                      # Adds permissions + hooks to existing skills
│   │   └── SKILL.md
│   ├── audit/                      # Reviews permission blocks for anti-patterns
│   │   └── SKILL.md
│   └── doctor/                     # Checks install health, version drift, etc.
│       └── SKILL.md
└── references/
    └── permission-anti-patterns.md
```

## Install Path

`~/.permitcrab/` — outside `.claude/` so it's not coupled to Claude Code's internal directory structure. Contains:

```
~/.permitcrab/
├── version                         # Installed version for doctor to check
├── resolve-permissions.sh
├── auto-deny-dangerous.sh
├── auto-approve-safe.sh
└── permission-notification.sh
```

## How Each Skill Works

### permitcrab:install

Runs `scripts/install.sh` which copies the scripts to `~/.permitcrab/`, writes a version file, and makes everything executable. Idempotent — safe to re-run for upgrades.

### permitcrab:setup

This is the interesting one. It reads a target SKILL.md, and:

1. If no `permissions:` block exists, asks what the skill needs and writes one
2. Adds the `PermissionRequest` hook entries pointing to `~/.permitcrab/resolve-permissions.sh` (not `${CLAUDE_PLUGIN_ROOT}`)
3. Can also wire up the plugin's `hooks.json` for the global hooks (auto-deny, auto-approve, notification)

The hook registration in SKILL.md would look like:

```yaml
hooks:
  PermissionRequest:
    - matcher: Bash
      hooks:
        - type: command
          command: "~/.permitcrab/resolve-permissions.sh bash ${CLAUDE_SKILL_DIR}"
          timeout: 5
```

This works because `CLAUDE_SKILL_DIR` is still set by the runtime — the resolver reads permissions from whatever skill is active, regardless of where the resolver script lives.

### permitcrab:audit

Reads permission blocks across a plugin or workspace and flags anti-patterns (overly broad regexes, missing anchors, permissions declared but no hook wired up, etc.). Uses the reference doc.

### permitcrab:doctor

Checks:

- Are scripts present at `~/.permitcrab/`?
- Version match between installed and plugin source?
- Are `hooks.json` entries pointing to the right path?
- Are SKILL.md hooks wired correctly?
- Are there skills with `permissions:` but no hook, or hooks but no `permissions:`?
