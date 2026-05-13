#!/bin/bash
# Auto-deny dangerous Bash commands. Fires as a global safety net regardless of
# whether the active skill declares any permissions.

INPUT=$(cat)

COMMAND=$(echo "$INPUT" | jq -r '.tool_input.command // empty')
if [[ $? -ne 0 ]] || [[ -z "$COMMAND" ]]; then
  exit 0
fi

NORMALIZED_COMMAND=$(echo "$COMMAND" | tr -s '[:space:]' ' ' | sed 's/^ //; s/ $//')

DANGEROUS_PATTERNS=(
  # Destructive rm targeting /, ~, or . — catches `rm -rf /`, `rm /`, `rm -rf foo /`
  # (last positional is /) and the same for ~ and .
  "^rm[[:space:]].*[[:space:]]+/[[:space:]]*$"
  "^rm[[:space:]].*[[:space:]]+~[[:space:]]*$"
  "^rm[[:space:]].*[[:space:]]+\\.[[:space:]]*$"
  "^rm[[:space:]]+/[[:space:]]*$"
  "^rm[[:space:]]+~[[:space:]]*$"
  "rm[[:space:]].*--no-preserve-root"
  "/bin/rm[[:space:]]+-[rRfF]"
  "\\\\rm[[:space:]]+-[rRfF]"

  # Disk/filesystem destruction
  ">[[:space:]]*/dev/sd"
  ">[[:space:]]*/dev/nvme"
  "mkfs\\."
  "dd[[:space:]]+if="
  "wipefs"
  "shred[[:space:]]"

  # Fork bomb and resource exhaustion
  ":\\(\\)\\{.*:\\|:.*\\};:"
  "while[[:space:]]+true.*fork"

  # Dangerous permission changes
  "chmod[[:space:]]+-R[[:space:]]+777[[:space:]]+/"
  "chmod[[:space:]]+777[[:space:]]+-R[[:space:]]+/"
  "chown[[:space:]]+-R[[:space:]]+.*[[:space:]]+/"

  # Sudo with dangerous commands
  "sudo[[:space:]]+rm"
  "sudo[[:space:]]+chmod"
  "sudo[[:space:]]+chown"
  "sudo[[:space:]]+dd"
  "sudo[[:space:]]+mkfs"
  "sudo[[:space:]]+bash"
  "sudo[[:space:]]+sh"

  # Git destructive operations on protected branches
  "git[[:space:]]+push.*--force.*main"
  "git[[:space:]]+push.*--force.*master"
  "git[[:space:]]+push.*-f[[:space:]].*main"
  "git[[:space:]]+push.*-f[[:space:]].*master"
  "git[[:space:]]+push[[:space:]]+-f[[:space:]]+origin[[:space:]]+main"
  "git[[:space:]]+push[[:space:]]+-f[[:space:]]+origin[[:space:]]+master"
  "git[[:space:]]+reset[[:space:]]+--hard[[:space:]]+origin/main"
  "git[[:space:]]+reset[[:space:]]+--hard[[:space:]]+origin/master"

  # Database destruction
  "DROP[[:space:]]+DATABASE"
  "DROP[[:space:]]+TABLE"
  "TRUNCATE[[:space:]]"
  "DELETE[[:space:]]+FROM.*WHERE[[:space:]]+1[[:space:]]*=[[:space:]]*1"
  "DELETE[[:space:]]+FROM.*WHERE[[:space:]]+true"

  # Remote code execution via piped downloads
  "curl[[:space:]].*\\|[[:space:]]*bash"
  "curl[[:space:]].*\\|[[:space:]]*sh"
  "wget[[:space:]].*\\|[[:space:]]*bash"
  "wget[[:space:]].*\\|[[:space:]]*sh"
  "curl[[:space:]].*\\|[[:space:]]*sudo"
  "wget[[:space:]].*\\|[[:space:]]*sudo"

  # Encoded command execution
  "base64[[:space:]].*--decode.*\\|[[:space:]]*bash"
  "base64[[:space:]]+-d.*\\|[[:space:]]*bash"

  # Eval and indirect execution
  "eval[[:space:]]+\\$\\("
  "\\$\\(.*\\)[[:space:]]*\\|[[:space:]]*bash"

  # Network exfiltration tools with suspicious flags
  "nc[[:space:]]+-e"
  "netcat[[:space:]]+-e"
  "ncat[[:space:]]+-e"

  # Process manipulation
  "kill[[:space:]]+-9[[:space:]]+-1"
  "killall[[:space:]]+-9"
  "pkill[[:space:]]+-9[[:space:]]+"

  # History/audit tampering
  "history[[:space:]]+-c"
  "history[[:space:]]+-w"
  ">[[:space:]]*~/.bash_history"
  "rm.*\\.bash_history"

  # Environment manipulation for privilege escalation
  "export[[:space:]]+PATH=/"
  "export[[:space:]]+LD_PRELOAD"
  "export[[:space:]]+LD_LIBRARY_PATH"
)

for pattern in "${DANGEROUS_PATTERNS[@]}"; do
  if echo "$NORMALIZED_COMMAND" | grep -qiE "$pattern"; then
    mkdir -p ~/.permitcrab 2>/dev/null
    echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] BLOCKED: $COMMAND (pattern: $pattern)" >> ~/.permitcrab/security.log 2>/dev/null || true

    jq -n '{
      hookSpecificOutput: {
        hookEventName: "PermissionRequest",
        decision: {
          behavior: "deny",
          message: "Blocked: Potentially dangerous command matching security pattern"
        }
      }
    }'
    exit 2
  fi
done

exit 0
