---
name: setup
description: "Use when the user asks to set up permissions for a system, repo, plugin, or skill, when they want to whitelist or allowlist a command, auto-approve a tool call, tighten or narrow existing permissions, or stop being prompted about something a skill always does. Distinct from permitcrab:install, which sets up the plugin itself."
disable-model-invocation: true
allowed-tools: Edit, Write, MultiEdit Bash
---

1. Locate the target

If called with an explicit path, use it. Otherwise, infer from context:
- Run from a skill directory (contains `SKILL.md`): that skill.
- Run from a plugin root (contains `.claude-plugin/plugin.json` and `skills/`): use AskUserQuestion to ask which skill to set up or whether they want to set it up for all skills in that plugin.
- From a repository root: locate skills in `.claude/skills/` and use AskUserQuestion to ask which skill to set up or whether they want to set it up for all skills in that repository.

If multiple skills are the target, use TodoWrite to track the setup process for each skill, and use parallel agents to work on each skill simultaneously.

2. Analyze the skill body

Carefully read through the skill body to identify:
- explicit or implied use of bash commands
- explicit or implied access to certain files (read, write/edit, or both)

3. Develop a plan

Based on the analysis, create a short, informal plan for the permissions block.
Some notes for your plan:
- Be as specific as possible - don't be afraid to be verbose. Good permissions are narrow and specific.:
  Example of good permissions:
  ```yaml
  permissions:
    paths:
      - pattern: ".claude/local/**/context.json"
        access: both
      - pattern: ".claude/**/config.json"
        access: read
      - pattern: ".claude/local/**/screenshots/manifest.json"
        access: both
    bash:
      - "^git branch --show-current"
      - "^jq -r '\\.localhost_port"
      - "^mkdir -p \\.claude/local/"
      - "^mdfind -name "
      - "^find ~ -name .* -maxdepth 5"
      - "^mv .*/.*\\.gif "
      - "^osascript -e 'set the clipboard to \\(read \\(POSIX file \""
  ```
- Bash patterns: constrained and specific to avoid unsafe, and unnecessarily overly-broad permissions.
- Path patterns: glob to the specific files the skill touches; `access` should be `read`, `write`, or `both` as appropriate. `write` is functionally for editing or writing files.

Present your plan to the user. Do not ask for their approval, simply state what you're going to do then proceed to the next step.

4. Inspect the existing permissions block, if any

Four cases:
  1. No `permissions:` key: proceed to the next step.
  2. Block exists, malformed: present the issue, propose a corrected version, ask for confirmation before overwriting.
  3. Block exists, well-formed, but doesn't cover what's needed: proceed to the next step.
  4. Block exists, well-formed, and already covers what's needed: report nothing to do and exit.

4. Apply the edit

Use `Edit` to modify only the `permissions:` block. Preserve all surrounding frontmatter exactly. Preserve key order. Preserve comments where the YAML allows.

If the target file would change in a way that's not a pure addition (e.g., narrowing an existing overly-broad pattern), back up to `<path>.bak` first.

5. Verify

After the edit:
- Re-read the file and confirm the YAML still parses (run a Python `yaml.safe_load` on the frontmatter).
- Confirm the `permissions:` run a test to make sure it would work as intended.
