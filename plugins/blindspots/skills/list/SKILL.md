---
name: list
description: "Use when the user asks to list, browse, show, or enumerate the blindspots store, optionally filtered by category or tag. Do not use when the user asks to capture, search by free text or applies_when, update, or consume blindspots - those are separate skills."
allowed-tools: Bash
argument-hint: [--category=<category>],[--tag=<tag>]
---

1. Run the script: ! node ${CLAUDE_SKILL_DIR}/scripts/list-blindspots.js $ARGUMENTS
2. Print the script's stdout to the user verbatim.
3. If the script exits non-zero, print its stderr verbatim and stop.
