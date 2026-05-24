# utilitry

A marketplace of utility plugins for Claude Code.

## Plugins

### [permitcrab](./plugins/permitcrab)

A whitelist-based permission system for Claude Code skills. Declare what a skill is allowed to do in its `SKILL.md` frontmatter; anything not whitelisted falls through to the normal permission flow. Includes a dangerous-command safety net (`rm -rf /`, `git push --force main`, `curl | bash`, etc.) and desktop notifications when human input is actually needed.

### [notably](./plugins/notably)

Capture and act on todos, reminders, and notes. Items live as markdown files with YAML frontmatter under `~/.notably/`. Reminders can fire via SessionStart surfacing, scheduled remote agents, or local macOS notifications. Slash-only; no model auto-triggering.

### [blindspots](./plugins/blindspots)

Capture, browse, and consume agentic "blindspots" - default tendencies that produce bad outputs in specific contexts, absent intervention. Records live as markdown with YAML frontmatter under `~/.blindspots/`. Includes an agent-facing `/blindspots:relevant` skill that takes keywords and returns full records whose tags or categories union-match, so a calling agent can self-check before acting.

## Install

Add this marketplace in Claude Code:

```
/plugin marketplace add brennacodes/utilitry
```

Then install a plugin:

```
/plugin install permitcrab@utilitry
/plugin install notably@utilitry
/plugin install blindspots@utilitry
```

## Layout

```
utilitry/
├── .claude-plugin/marketplace.json
└── plugins/
    ├── permitcrab/
    ├── notably/
    └── blindspots/
```

## Development

To test a plugin locally during development, you can use the following command:

```
claude --plugin-dir path/to/plugin/repo
```
