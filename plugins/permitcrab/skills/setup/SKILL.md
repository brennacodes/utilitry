---
name: setup
description: "Use when the user asks to set up permissions for a system, repo, plugin, or skill, when they want to whitelist or allowlist a command, auto-approve a tool call, tighten or narrow existing permissions, or stop being prompted about something a skill always does. Distinct from permitcrab:install, which sets up the plugin itself."
disable-model-invocation: true
allowed-tools:
  - "Edit"
  - "Write"
  - "MultiEdit"
  - "Bash"
  - "SlashCommand"
permissions:
  paths:
    - pattern: "**/permitcrab/skills/setup-test/SKILL.md"
      access: both
    - pattern: "**/permitcrab/skills/setup-test/test-plan.json"
      access: both
    - pattern: "**/permitcrab/skills/setup-test/last-report.json"
      access: read
  bash:
    - "^\\S+/permitcrab/skills/setup/scripts/validate-frontmatter\\.js($| )"
    - "^\\S+/permitcrab/skills/setup/scripts/setup-test-prepare\\.js($| )"
    - "^\\S+/permitcrab/skills/setup/scripts/setup-test-restore\\.js($| )"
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

5. Apply the edit

Use `Edit` to modify only the `permissions:` block. Preserve all surrounding frontmatter exactly. Preserve key order. Preserve comments where the YAML allows.

If the target file would change in a way that's not a pure addition (e.g., narrowing an existing overly-broad pattern), back up to `<path>.bak` first.

6. Verify

Two-phase check. Both phases must pass before declaring the setup complete.

### 6a. Validate the YAML

Run:

```bash
${CLAUDE_PLUGIN_ROOT}/skills/setup/scripts/validate-frontmatter.js <path-to-edited-SKILL.md>
```

Non-zero exit means the frontmatter no longer parses. Restore the `.bak` (if one was created) and re-do step 5 -- do not proceed.

### 6b. Test the permissions live

This phase confirms the candidate `permissions:` block actually produces the intended approve / passthrough / deny outcomes when real requests fire through the resolver. It uses the `permitcrab:setup-test` skill as a harness.

1. **Build the test plan.** From the candidate `permissions:` block, generate `test-plan.json`. The plan is an object with a `cases` array; each case is `{id, tool, input, expected}`. Coverage rules:

   - **Positive bash matches**: for every bash pattern, attempt to synthesize one command by:
     1. Strip leading `^` and trailing `$`.
     2. For each alternation `(a|b|...)`, replace with the first branch (`a`).
     3. For each optional group `(...)?`, drop it entirely.
     4. Unescape `\.` to `.` and `\\` to `\`.

     If the resulting string still contains any regex metacharacter (`.`, `*`, `+`, `?`, `[`, `]`, `\`, `|`, `(`, `)`, `{`, `}`) or is empty, emit the case with `"expected": "untestable"` and a `reason` describing which metacharacter blocked synthesis. Otherwise emit a positive case with `expected: approve`.

     Worked examples:
     - `^git status$` -> `git status` (testable).
     - `^git (status|diff)( --[a-z]+)?$` -> `git status` (testable: alternation collapses to first branch, optional group dropped).
     - `^find [^[:space:]]+ -name` -> untestable (character class `[^[:space:]]+` remains).
   - **Positive path matches**: for every path pattern, synthesize one absolute file path that matches the glob. Rules: anchor under `/tmp/permitcrab-synth/`, replace `**` segments with `synth`, replace each `*` with `x`. Example: `*.md` -> `/tmp/permitcrab-synth/x.md`. Example: `**/permitcrab/skills/setup-test/SKILL.md` -> `/tmp/permitcrab-synth/synth/permitcrab/skills/setup-test/SKILL.md`. Expected: `approve` (use the tool that matches `access`: `Read` for `read` and `both`, `Write` for `write` and `both`).
   - **Negative access checks**: for every path entry with `access: read`, add a Write case for the same path expecting `passthrough`. For every entry with `access: write`, add a Read case expecting `passthrough`.
   - **Unmatched falls through**: include at least one Bash case (e.g., `echo unrelated-1234`) and one path case (e.g., `/tmp/permitcrab-unrelated-1234.txt`) clearly outside any declared pattern. Expected: `passthrough`.

   Write `test-plan.json` to a working location of your choice (e.g., `${CLAUDE_PLUGIN_ROOT}/skills/setup-test/test-plan.json` directly, or a temp file passed to prepare).

2. **Extract the candidate permissions block** into a standalone YAML file (just the `permissions:` mapping). Save it to a temp file.

3. **Prepare the harness**:

   ```bash
   ${CLAUDE_PLUGIN_ROOT}/skills/setup/scripts/setup-test-prepare.js <perms.yaml> <test-plan.json>
   ```

4. **Invoke the harness**: use the `SlashCommand` tool to run `/permitcrab:setup-test`. The harness reads its own injected permissions and the test plan, replays every case through the live resolver, and writes a structured report to `${CLAUDE_PLUGIN_ROOT}/skills/setup-test/last-report.json`.

5. **Read the report**. Each case has an `outcome` of `pass`, `fail`, or `warn`. If any case is `fail`, the candidate permissions do not behave as intended; surface the failures to the user and offer to revise (loop back to step 3). If only `warn` cases exist, list them so the user can decide whether to tighten the patterns.

6. **Restore the harness** regardless of the outcome:

   ```bash
   ${CLAUDE_PLUGIN_ROOT}/skills/setup/scripts/setup-test-restore.js
   ```

   This must run even on failure; otherwise the setup-test skill is left in a non-baseline state.

Only declare setup complete when 6a passes and 6b reports zero failures.
