#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { readStdin, logSecurity } = require(path.join(__dirname, 'lib', 'io'));

function which(cmd) {
  const envPath = process.env.PATH || '';
  const parts = envPath.split(path.delimiter);
  for (const dir of parts) {
    if (!dir) continue;
    const candidate = path.join(dir, cmd);
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch (_err) {}
  }
  return '';
}

function sanitizeControl(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code >= 0 && code <= 31) continue;
    out += s[i];
  }
  return out;
}

function sanitizeApplescript(s) {
  return sanitizeControl(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function sanitizeShell(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const code = s.charCodeAt(i);
    if (ch === '\\' || ch === '`' || ch === '$' || ch === '"' || ch === "'") continue;
    if (code >= 0 && code <= 31) continue;
    out += ch;
  }
  return out.replace(/[\n\r]/g, ' ');
}

(async () => {
  const raw = await readStdin();
  let obj = {};
  try { obj = JSON.parse(raw); } catch (_err) { obj = {}; }

  let message = (typeof obj.message === 'string' && obj.message) ? obj.message : 'Permission needed';
  let title = (typeof obj.title === 'string' && obj.title) ? obj.title : 'Claude Code';

  message = message.slice(0, 200);
  title = title.slice(0, 50);

  const osa = which('osascript');
  if (osa) {
    const safeMessage = sanitizeApplescript(message);
    const safeTitle = sanitizeApplescript(title);
    const script = 'display notification "' + safeMessage + '" with title "' + safeTitle + '" sound name "Glass"';
    spawnSync(osa, ['-e', script], { stdio: 'ignore' });
    return;
  }

  const ns = which('notify-send');
  if (ns) {
    const safeMessage = sanitizeShell(message);
    const safeTitle = sanitizeShell(title);
    spawnSync(ns, ['--', safeTitle, safeMessage, '--urgency=normal'], { stdio: 'ignore' });
    return;
  }

  const psh = which('powershell.exe');
  if (psh) {
    const safeMessage = sanitizeShell(message);
    const safeTitle = sanitizeShell(title);
    const psScript = '\n    Add-Type -AssemblyName System.Windows.Forms\n    $notify = New-Object System.Windows.Forms.NotifyIcon\n    $notify.Icon = [System.Drawing.SystemIcons]::Information\n    $notify.Visible = $true\n    $notify.ShowBalloonTip(5000, $env:SAFE_TITLE, $env:SAFE_MESSAGE, [System.Windows.Forms.ToolTipIcon]::Info)\n  ';
    spawnSync(psh, ['-Command', psScript], {
      stdio: 'ignore',
      env: Object.assign({}, process.env, { SAFE_TITLE: safeTitle, SAFE_MESSAGE: safeMessage }),
    });
    return;
  }

  process.stdout.write('');
})().catch((err) => {
  try { logSecurity('ERROR ' + (process.argv[1] || 'permission-notification.js') + ': ' + (err && (err.stack || err.message) || String(err))); } catch (_e) {}
  process.exit(0);
});
