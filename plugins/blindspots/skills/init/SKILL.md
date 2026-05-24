---
name: init
description: "Use when the user asks to initialize, set up, bootstrap, or create the blindspots store at ~/.blindspots/. Idempotent. Do not use when the user asks to capture, list, search, update, or consume blindspots - those are separate skills."
allowed-tools: Bash
---

! node ${CLAUDE_SKILL_DIR}/scripts/init-blindspots.js

Print the script's stdout to the user verbatim.
