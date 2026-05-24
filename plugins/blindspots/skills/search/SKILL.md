---
name: search
description: "Use when the user asks to search, find, or look up blindspots by category, tag, applies_when substring, or free text. Do not use when the user asks for an unfiltered list (use list), to capture a new record, or to update an existing one."
disable-model-invocation: true
allowed-tools: Bash
argument-hint: ["--category", "--tag", "--applies-when", "--text", "--all"]
---

! node ${CLAUDE_SKILL_DIR}/scripts/search-blindspots.js $ARGUMENTS

1. Print the script's stdout to the user verbatim.
2. If the script exits non-zero, print its stderr verbatim and stop.
