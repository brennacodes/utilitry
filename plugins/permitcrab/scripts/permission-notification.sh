#!/bin/bash
# Desktop notification when Claude Code needs human permission approval.
# Fires only when PermissionRequest hooks did not auto-resolve the request.

INPUT=$(cat)
MESSAGE=$(echo "$INPUT" | jq -r '.message // "Permission needed"') || MESSAGE="Permission needed"
TITLE=$(echo "$INPUT" | jq -r '.title // "Claude Code"') || TITLE="Claude Code"

if [[ -z "$MESSAGE" ]]; then
  MESSAGE="Permission needed"
fi
if [[ -z "$TITLE" ]]; then
  TITLE="Claude Code"
fi

sanitize_applescript() {
  local input="$1"
  local clean=$(printf '%s' "$input" | tr -d '\000-\037')
  printf '%s' "$clean" | sed 's/\\/\\\\/g; s/"/\\"/g'
}

sanitize_shell() {
  local input="$1"
  printf '%s' "$input" | tr -d '\\\`$"'"'" | tr -d '\000-\037' | tr '\n\r' '  '
}

MESSAGE="${MESSAGE:0:200}"
TITLE="${TITLE:0:50}"

if command -v osascript &> /dev/null; then
  SAFE_MESSAGE=$(sanitize_applescript "$MESSAGE")
  SAFE_TITLE=$(sanitize_applescript "$TITLE")
  osascript -e "display notification \"${SAFE_MESSAGE}\" with title \"${SAFE_TITLE}\" sound name \"Glass\"" 2>/dev/null
  exit 0
fi

if command -v notify-send &> /dev/null; then
  SAFE_MESSAGE=$(sanitize_shell "$MESSAGE")
  SAFE_TITLE=$(sanitize_shell "$TITLE")
  notify-send -- "${SAFE_TITLE}" "${SAFE_MESSAGE}" --urgency=normal 2>/dev/null
  exit 0
fi

if command -v powershell.exe &> /dev/null; then
  SAFE_MESSAGE=$(sanitize_shell "$MESSAGE")
  SAFE_TITLE=$(sanitize_shell "$TITLE")
  SAFE_TITLE="$SAFE_TITLE" SAFE_MESSAGE="$SAFE_MESSAGE" powershell.exe -Command '
    Add-Type -AssemblyName System.Windows.Forms
    $notify = New-Object System.Windows.Forms.NotifyIcon
    $notify.Icon = [System.Drawing.SystemIcons]::Information
    $notify.Visible = $true
    $notify.ShowBalloonTip(5000, $env:SAFE_TITLE, $env:SAFE_MESSAGE, [System.Windows.Forms.ToolTipIcon]::Info)
  ' 2>/dev/null
  exit 0
fi

printf '\a'
exit 0
