---
name: relevant
description: "Use when an agent wants the blindspots that apply to its current task, the diff it is reviewing, the plan it is drafting, or any other working context. Pass keywords describing that context. Do not use when the caller wants to browse or text-search the store (use list or search)."
allowed-tools:
  - "Bash"
---

1. Pick keywords from the current context. Use the words that describe what the work is about: tags the caller would naturally apply, plus categories from the closed set (code, planning, review, debugging, communication). Lowercase, single tokens.
2. Run `node ${CLAUDE_SKILL_DIR}/scripts/relevant-blindspots.js --keyword <k1> --keyword <k2> ...`. Repeat the flag once per keyword.
3. Each returned record describes a default agentic tendency to avoid in the current context. Read the Behavior of each returned record to understand the tendency.
4. Treat each Mitigation as a direct counter-instruction to follow while doing the current work.
5. If a returned record has `user_intervention_required: true`, surface the blindspot's name and Behavior to the user and get explicit direction before proceeding with any action that would trigger it. Do not silently apply the mitigation.
6. If a returned record has `user_intervention_required: false`, apply the mitigation silently.
7. When spawning a subsequent agent in the same context, pass the same returned records to it so it self-checks too.
