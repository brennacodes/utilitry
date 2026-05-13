1. **`${CLAUDE_SKILL_DIR}` in hook command strings is not clearly documented for hook contexts.** The docs describe it as a *string substitution* available in skill content (bash-injection blocks inside SKILL.md), not as an env var exported to hook subprocess shells. Your snippet at permitcrab-design.md:71 relies on it being substituted inside a `hooks:` command. **Verify with a 5-line test plugin before building anything else** — if it doesn't substitute there, the whole `setup` skill needs a different strategy (e.g., write the absolute skill path into the SKILL.md hook at registration time, or read `CLAUDE_PROJECT_DIR`/walk up from `$PWD`).
- does each skill need it's own hook declaration? or can the hook be at the plugin/user level? I think i have a `test` skill that tested whether $CLAUDE_SKILL_DIR was available in the hook's script and it was, so the script can access the frontmatter needed to resolve the permissions without requiring the hook declaration in EVERY skill's SKILL.md file.


2. **`permissions:` block in SKILL.md frontmatter is not a Claude Code construct.** The docs list `allowed-tools` but no `permissions:` field. This is fine — it's permitcrab's own convention — but the design should say so explicitly so future readers don't think they're reading a Claude Code feature. (See lines 60, 78, 89, 98.)
- no shit. that's the entire point of permitcrab. it enables permissions whitelisting on a user's system so they can use it to declare explicit permissions and let anything not explicitly permitted fall through to the usual Claude Code permissions flow.


3. **Open Question #2 (tilde expansion) is already answerable** — per the settings docs, `~/` does expand in hook command paths. You can resolve it in the design rather than leaving it open. (Still worth a one-line smoke test, but no longer architectural risk.)
- ok... i'm having trouble seeing what needs fixing or verifying here. it sounds verified and nothing needs fixing?


4. **Version-drift risk in the install model.** If a user updates the permitcrab plugin but forgets to re-run `permitcrab:install`, `~/.permitcrab/` keeps stale scripts. `doctor` catches it after the fact, but consider: either ship a `SessionStart` hook in permitcrab's `hooks.json` that runs install when the version file is missing/stale, or have `doctor` auto-repair when it detects drift.
- yes it needs a sessionstart hook.


5. **The `setup` skill is doing YAML surgery on other plugins' SKILL.md files.** That's the riskiest piece of the whole system and gets a single line (60-62). Worth a sub-section: how it merges into existing frontmatter, how it handles existing `hooks:` blocks, what happens on re-run, whether it backs up the file.
- absolutely all of that should be handled and the script should be well tested. it should check to see if there are existing permissions, or whether new ones are being added or what. but that's the whole point of this system and it should be handled by an agent that can both do the surgical edits and make decisions about what to do, not be left to a flimsy script.


6. **`audit` skill scope is unspecified** (line 79): does it walk `~/.claude/plugins/`, the current workspace, an arg path? Worth nailing down.
- audit works broadly or narrowly depending on where it's called from and what it's called with (args). if it's called from the root of a plugin, it will audit skills in that plugin. if it's called from a skill, it will audit that skill. if it's called from anywhere else, the context provided should determine what it's run against.


7. **Migration step 3** (line 97): "Move global hooks out of their `hooks.json`" — needs to handle the case where a plugin's `hooks.json` mixes global hooks with skill-specific ones. Don't just delete the file.
- not applicable. this has been removed. there is no "migration". not a thing.


8. **Per your CLAUDE.md rule #6**, finalized plans shouldn't carry "Open Questions" sections. If this doc is becoming the plan, the three open questions should be resolved (via `AskUserQuestion` if needed) and folded into the design before you start building.
- correct. already removed.


## Minor

- `hooks/hooks.json` path (line 14): confirm this is the layout Claude Code expects for plugins, vs. `hooks.json` at plugin root.
  - didn't you look at the docs already?

- `install.sh` should `chmod +x` each script and verify the copy succeeded before writing the `version` file — otherwise a partial install looks healthy to `doctor`.
  - yes.
