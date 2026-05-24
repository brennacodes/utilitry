---
name: update
description: "Use when the user asks to edit, modify, or change an existing blindspot record identified by slug. Do not use when the user asks to create a new record (use capture), list, search, or consume blindspots."
allowed-tools: Bash
argument-hint: ["--slug <slug>", "--name <text>", "--behavior <text>", "--signal <text>", "--mitigation <text>", "--set-categories <a,b,c>", "--set-tags <a,b,c>", "--set-applies-when <a;b;c>", "--add-tag <name>", "--remove-tag <name>", "--add-category <name>", "--remove-category <name>", "--user-intervention-required <true|false>"]
---

1. Resolve the target slug from $ARGUMENTS or by asking the user. The slug is required.
2. Confirm the user's intended edits and map each one to a flag. Available flags: --slug <slug> (required), --name <text>, --behavior <text>, --signal <text>, --mitigation <text>, --set-categories <a,b,c>, --set-tags <a,b,c>, --set-applies-when <a;b;c>, --add-tag <name> (repeatable), --remove-tag <name> (repeatable), --add-category <name> (repeatable), --remove-category <name> (repeatable), --user-intervention-required <true|false>.
3. If the user is changing --user-intervention-required, prompt them to confirm explicitly before proceeding. The flag governs consumer-agent behavior, so a flip should be intentional.
4. Invoke the script: ! node ${CLAUDE_SKILL_DIR}/scripts/update-blindspot.js $ARGUMENTS
5. Print the script's stdout to the user verbatim.
6. If the script exits non-zero, print its stderr verbatim and stop.
