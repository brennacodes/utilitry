# utilitry

A marketplace of utility plugins for Claude Code.

## Plugins

### [permitcrab](./plugins/permitcrab)

A whitelist-based permission system for Claude Code skills. Declare what a skill is allowed to do in its `SKILL.md` frontmatter; anything not whitelisted falls through to the normal permission flow. Includes a dangerous-command safety net (`rm -rf /`, `git push --force main`, `curl | bash`, etc.) and desktop notifications when human input is actually needed.

### [notably](./plugins/notably)

Capture and act on todos, reminders, and notes. Items live as markdown files with YAML frontmatter under `~/.notably/`. Reminders can fire via SessionStart surfacing, scheduled remote agents, or local macOS notifications. Slash-only; no model auto-triggering.

## Install

Add this marketplace in Claude Code:

```
/plugin marketplace add brennacodes/utilitry
```

Then install a plugin:

```
/plugin install permitcrab@utilitry
/plugin install notably@utilitry
```

## Layout

```
utilitry/
├── .claude-plugin/marketplace.json
└── plugins/
    ├── permitcrab/
    └── notably/
```
