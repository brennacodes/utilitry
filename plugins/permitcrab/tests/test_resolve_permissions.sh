#!/bin/bash
# Tests for resolve-permissions.js.
# Run from the plugin root: bash tests/test_resolve_permissions.sh

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PLUGIN_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
RESOLVER="$PLUGIN_ROOT/scripts/resolve-permissions.js"
HELPERS="$SCRIPT_DIR/lib"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

pass=0
fail=0

run_test() {
  local name="$1"
  shift
  if "$@"; then
    echo "  PASS  $name"
    pass=$((pass + 1))
  else
    echo "  FAIL  $name"
    fail=$((fail + 1))
  fi
}

write_skill() {
  local dir="$1"
  local body="$2"
  mkdir -p "$dir"
  printf '%s\n' "$body" > "$dir/SKILL.md"
}

bash_request() {
  node "$HELPERS/make-request.js" bash "$1"
}

read_request() {
  node "$HELPERS/make-request.js" read "$1"
}

write_request() {
  node "$HELPERS/make-request.js" write "$1"
}

decision_of() {
  node "$HELPERS/get-decision.js"
}

write_transcript_with_tool_use() {
  local file="$1"
  local skill_name="$2"
  local tool_use_id="$3"
  node -e '
    const fs = require("fs");
    const [file, skill, id] = process.argv.slice(1);
    const line = JSON.stringify({
      type: "assistant",
      attributionSkill: skill,
      message: { content: [{ type: "tool_use", id, name: "Bash", input: {} }] },
    });
    fs.writeFileSync(file, line + "\n");
  ' "$file" "$skill_name" "$tool_use_id"
}

bash_request_with_transcript() {
  local command="$1"
  local transcript_path="$2"
  local tool_use_id="$3"
  node -e '
    const [cmd, tp, id] = process.argv.slice(1);
    process.stdout.write(JSON.stringify({
      tool_name: "Bash",
      tool_input: { command: cmd },
      transcript_path: tp,
      tool_use_id: id,
    }));
  ' "$command" "$transcript_path" "$tool_use_id"
}

test_approves_matching_bash_pattern() {
  local skill="$TMP/skill1"
  write_skill "$skill" '---
name: test
permissions:
  bash:
    - "^git status$"
---
body'
  local out
  out=$(bash_request "git status" | "$RESOLVER" bash "$skill")
  [[ "$(echo "$out" | decision_of)" == "allow" ]]
}

test_falls_through_on_unmatched_bash() {
  local skill="$TMP/skill2"
  write_skill "$skill" '---
name: test
permissions:
  bash:
    - "^git status$"
---
body'
  local out
  out=$(bash_request "git push" | "$RESOLVER" bash "$skill")
  [[ "$(echo "$out" | decision_of)" == "passthrough" ]]
}

test_denies_chaining_operators() {
  local skill="$TMP/skill3"
  write_skill "$skill" '---
name: test
permissions:
  bash:
    - "^git status"
---
body'
  local out
  out=$(bash_request "git status; rm -rf /" | "$RESOLVER" bash "$skill")
  [[ "$(echo "$out" | decision_of)" == "deny" ]]
}

test_denies_find_with_exec() {
  local skill="$TMP/skill4"
  write_skill "$skill" '---
name: test
permissions:
  bash:
    - "^find "
---
body'
  local out
  out=$(bash_request "find . -name foo -exec rm {} \\;" | "$RESOLVER" bash "$skill")
  [[ "$(echo "$out" | decision_of)" == "deny" ]]
}

test_skips_permissive_pattern() {
  local skill="$TMP/skill5"
  write_skill "$skill" '---
name: test
permissions:
  bash:
    - ".*"
---
body'
  local out
  out=$(bash_request "git status" | "$RESOLVER" bash "$skill")
  [[ "$(echo "$out" | decision_of)" == "passthrough" ]]
}

test_falls_through_without_skill_dir() {
  local out
  out=$(bash_request "git status" | "$RESOLVER" bash "")
  [[ "$(echo "$out" | decision_of)" == "passthrough" ]]
}

test_falls_through_when_skill_md_missing() {
  local skill="$TMP/skill6"
  mkdir -p "$skill"
  local out
  out=$(bash_request "git status" | "$RESOLVER" bash "$skill")
  [[ "$(echo "$out" | decision_of)" == "passthrough" ]]
}

test_falls_through_when_no_permissions_block() {
  local skill="$TMP/skill7"
  write_skill "$skill" '---
name: test
---
body'
  local out
  out=$(bash_request "git status" | "$RESOLVER" bash "$skill")
  [[ "$(echo "$out" | decision_of)" == "passthrough" ]]
}

test_derives_tool_type_from_tool_name() {
  local skill="$TMP/skill8"
  write_skill "$skill" '---
name: test
permissions:
  bash:
    - "^git status$"
---
body'
  local out
  out=$(bash_request "git status" | "$RESOLVER" auto "$skill")
  [[ "$(echo "$out" | decision_of)" == "allow" ]]
}

test_approves_matching_read_path() {
  local skill="$TMP/skill9"
  write_skill "$skill" '---
name: test
permissions:
  paths:
    - pattern: "*.md"
      access: read
---
body'
  local out
  out=$(read_request "$TMP/notes.md" | "$RESOLVER" read "$skill")
  [[ "$(echo "$out" | decision_of)" == "allow" ]]
}

test_does_not_approve_read_for_write_access_only() {
  local skill="$TMP/skill10"
  write_skill "$skill" '---
name: test
permissions:
  paths:
    - pattern: "*.md"
      access: write
---
body'
  local out
  out=$(read_request "$TMP/notes.md" | "$RESOLVER" read "$skill")
  [[ "$(echo "$out" | decision_of)" == "passthrough" ]]
}

test_approves_write_with_both_access() {
  local skill="$TMP/skill11"
  write_skill "$skill" '---
name: test
permissions:
  paths:
    - pattern: "*.md"
      access: both
---
body'
  local out
  out=$(write_request "$TMP/notes.md" | "$RESOLVER" write "$skill")
  [[ "$(echo "$out" | decision_of)" == "allow" ]]
}

test_denies_path_with_shell_operators() {
  local skill="$TMP/skill12"
  write_skill "$skill" '---
name: test
permissions:
  paths:
    - pattern: "*.md"
      access: read
---
body'
  local out
  out=$(read_request "$TMP/bad;rm.md" | "$RESOLVER" read "$skill")
  [[ "$(echo "$out" | decision_of)" == "deny" ]]
}

test_canonicalizes_non_existent_path() {
  local skill="$TMP/skill15"
  write_skill "$skill" '---
name: test
permissions:
  paths:
    - pattern: "*.md"
      access: read
---
body'
  local missing="$TMP/does-not-exist-$$.md"
  rm -f "$missing"
  local out
  out=$(read_request "$missing" | "$RESOLVER" read "$skill")
  [[ "$(echo "$out" | decision_of)" == "allow" ]]
}

test_canonicalizes_through_symlink() {
  local skill="$TMP/skill16"
  write_skill "$skill" '---
name: test
permissions:
  paths:
    - pattern: "*.md"
      access: read
---
body'
  local real_dir="$TMP/real-dir"
  local link_dir="$TMP/link-dir"
  mkdir -p "$real_dir"
  rm -f "$link_dir"
  ln -s "$real_dir" "$link_dir"
  local file="$real_dir/inside.md"
  echo "x" > "$file"
  local out
  out=$(read_request "$link_dir/inside.md" | "$RESOLVER" read "$skill")
  [[ "$(echo "$out" | decision_of)" == "allow" ]]
}

test_posix_bracket_pattern_silently_mismatches() {
  # Locks in current JS-regex behavior: POSIX bracket expressions like
  # [^[:space:]] do NOT match non-whitespace under ECMA regex, so a pattern
  # using them will fall through on a real path. Documents the hazard so
  # future regressions surface here.
  local skill="$TMP/skill17"
  write_skill "$skill" '---
name: test
permissions:
  bash:
    - "^bash [^[:space:]]+/permitcrab/scripts/install\\.sh$"
---
body'
  local out
  out=$(bash_request "bash /home/user/permitcrab/scripts/install.sh" | "$RESOLVER" bash "$skill")
  [[ "$(echo "$out" | decision_of)" == "passthrough" ]]
}

test_resolves_skill_from_transcript_attribution() {
  local home_dir="$TMP/resolve-home1"
  local skill="$home_dir/.claude/skills/tx-test1"
  write_skill "$skill" '---
name: tx-test1
permissions:
  bash:
    - "^git status$"
---
body'
  local transcript="$TMP/transcript1.jsonl"
  write_transcript_with_tool_use "$transcript" "tx-test1" "toolu_x1"
  local req
  req=$(bash_request_with_transcript "git status" "$transcript" "toolu_x1")
  local out
  out=$(echo "$req" | HOME="$home_dir" "$RESOLVER" auto)
  [[ "$(echo "$out" | decision_of)" == "allow" ]]
}

test_transcript_path_passthrough_when_attribution_missing() {
  local home_dir="$TMP/resolve-home2"
  local skill="$home_dir/.claude/skills/tx-test2"
  write_skill "$skill" '---
name: tx-test2
permissions:
  bash:
    - "^git status$"
---
body'
  local transcript="$TMP/transcript2.jsonl"
  node -e '
    const fs = require("fs");
    fs.writeFileSync(process.argv[1], JSON.stringify({
      type: "assistant",
      message: { content: [{ type: "tool_use", id: "toolu_x2" }] },
    }) + "\n");
  ' "$transcript"
  local req
  req=$(bash_request_with_transcript "git status" "$transcript" "toolu_x2")
  local out
  out=$(echo "$req" | HOME="$home_dir" "$RESOLVER" auto)
  [[ "$(echo "$out" | decision_of)" == "passthrough" ]]
}

test_transcript_path_passthrough_when_transcript_missing() {
  local req
  req=$(bash_request_with_transcript "git status" "$TMP/nope.jsonl" "toolu_x3")
  local out
  out=$(echo "$req" | "$RESOLVER" auto)
  [[ "$(echo "$out" | decision_of)" == "passthrough" ]]
}

test_transcript_attribution_resolves_plugin_skill() {
  local home_dir="$TMP/resolve-home3"
  local plugin_root="$TMP/plugin-cache/example/1.0"
  local skill="$plugin_root/skills/install"
  write_skill "$skill" '---
name: install
permissions:
  bash:
    - "^bash \\S+/install\\.sh$"
---
body'
  mkdir -p "$home_dir/.claude/plugins"
  node -e '
    const fs = require("fs");
    const [registry, pluginRoot] = process.argv.slice(1);
    fs.writeFileSync(registry, JSON.stringify({
      plugins: { example: [{ installPath: pluginRoot }] },
    }));
  ' "$home_dir/.claude/plugins/installed_plugins.json" "$plugin_root"

  local transcript="$TMP/transcript3.jsonl"
  write_transcript_with_tool_use "$transcript" "example:install" "toolu_x4"
  local req
  req=$(bash_request_with_transcript "bash /home/me/install.sh" "$transcript" "toolu_x4")
  local out
  out=$(echo "$req" | HOME="$home_dir" "$RESOLVER" auto)
  [[ "$(echo "$out" | decision_of)" == "allow" ]]
}

test_third_arg_override_takes_precedence_over_transcript() {
  local home_dir="$TMP/resolve-home4"
  local override_skill="$TMP/override-skill"
  write_skill "$override_skill" '---
name: override
permissions:
  bash:
    - "^echo override$"
---
body'
  local transcript="$TMP/transcript4.jsonl"
  write_transcript_with_tool_use "$transcript" "does-not-exist" "toolu_x5"
  local req
  req=$(bash_request_with_transcript "echo override" "$transcript" "toolu_x5")
  local out
  out=$(echo "$req" | HOME="$home_dir" "$RESOLVER" auto "$override_skill")
  [[ "$(echo "$out" | decision_of)" == "allow" ]]
}

test_S_shorthand_pattern_matches() {
  # Counterpart to the POSIX test: \S+ is the correct JS-regex shorthand for
  # non-whitespace and DOES match a real path.
  local skill="$TMP/skill18"
  write_skill "$skill" '---
name: test
permissions:
  bash:
    - "^bash \\S+/permitcrab/scripts/install\\.sh$"
---
body'
  local out
  out=$(bash_request "bash /home/user/permitcrab/scripts/install.sh" | "$RESOLVER" bash "$skill")
  [[ "$(echo "$out" | decision_of)" == "allow" ]]
}

echo "test_resolve_permissions.sh"
run_test "approves matching bash pattern" test_approves_matching_bash_pattern
run_test "falls through on unmatched bash" test_falls_through_on_unmatched_bash
run_test "denies chaining operators" test_denies_chaining_operators
run_test "denies find -exec" test_denies_find_with_exec
run_test "skips trivially permissive pattern" test_skips_permissive_pattern
run_test "falls through without skill dir" test_falls_through_without_skill_dir
run_test "falls through when SKILL.md missing" test_falls_through_when_skill_md_missing
run_test "falls through when no permissions block" test_falls_through_when_no_permissions_block
run_test "derives tool type from tool_name (Bash)" test_derives_tool_type_from_tool_name
run_test "approves matching read path" test_approves_matching_read_path
run_test "does not approve read when access=write only" test_does_not_approve_read_for_write_access_only
run_test "approves write when access=both" test_approves_write_with_both_access
run_test "denies path with shell operators" test_denies_path_with_shell_operators
run_test "canonicalizes non-existent path" test_canonicalizes_non_existent_path
run_test "canonicalizes through symlink in existing dir" test_canonicalizes_through_symlink
run_test "POSIX bracket pattern silently mismatches (locks in JS-regex behavior)" test_posix_bracket_pattern_silently_mismatches
run_test "resolves skill from transcript attributionSkill (user scope)" test_resolves_skill_from_transcript_attribution
run_test "passes through when transcript entry lacks attributionSkill" test_transcript_path_passthrough_when_attribution_missing
run_test "passes through when transcript file is missing" test_transcript_path_passthrough_when_transcript_missing
run_test "resolves plugin-namespaced skill via installed_plugins.json" test_transcript_attribution_resolves_plugin_skill
run_test "third-arg override takes precedence over transcript" test_third_arg_override_takes_precedence_over_transcript
run_test "\\S+ shorthand pattern matches real path" test_S_shorthand_pattern_matches

echo
echo "  $pass passed, $fail failed"
[[ $fail -eq 0 ]]
