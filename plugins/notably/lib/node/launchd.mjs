import { writeFileSync, unlinkSync, existsSync, symlinkSync, readlinkSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { readByHandle } from './item.mjs';
import { getField } from './frontmatter.mjs';
import { launchdDir, userLaunchAgentsDir } from './paths.mjs';
import { ensureDir } from './util.mjs';

function plistPath(handle) {
  return join(launchdDir(), `${handle}.plist`);
}

function symlinkPath(handle) {
  return join(userLaunchAgentsDir(), `com.notably.${handle}.plist`);
}

function jobLabel(handle) {
  return `com.notably.${handle}`;
}

function escapeXml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseISO(iso) {
  // launchd interprets StartCalendarInterval fields in the machine's local
  // timezone, so we convert the ISO instant to local-time components.
  const d = new Date(iso);
  return {
    minute: d.getMinutes(),
    hour: d.getHours(),
    day: d.getDate(),
    month: d.getMonth() + 1,
    weekday: d.getDay(),
  };
}

function buildIntervalEntries(due, recurrence) {
  const parts = parseISO(due);
  if (!recurrence) {
    return [{
      Minute: parts.minute,
      Hour: parts.hour,
      Day: parts.day,
      Month: parts.month,
    }];
  }
  switch (recurrence) {
    case 'daily':
      return [{ Minute: parts.minute, Hour: parts.hour }];
    case 'weekly':
      return [{ Minute: parts.minute, Hour: parts.hour, Weekday: parts.weekday }];
    case 'weekdays':
      return [1, 2, 3, 4, 5].map((wd) => ({ Minute: parts.minute, Hour: parts.hour, Weekday: wd }));
    case 'monthly':
      return [{ Minute: parts.minute, Hour: parts.hour, Day: parts.day }];
    default:
      throw new Error(`unknown recurrence: ${recurrence}`);
  }
}

function emitIntervalDict(entry) {
  const lines = ['<dict>'];
  for (const [k, v] of Object.entries(entry)) {
    lines.push(`  <key>${k}</key>`);
    lines.push(`  <integer>${v}</integer>`);
  }
  lines.push('</dict>');
  return lines.join('\n');
}

export function renderPlist({ handle, due, recurrence, wrapperPath }) {
  const intervals = buildIntervalEntries(due, recurrence);
  const intervalKey = intervals.length === 1
    ? `<key>StartCalendarInterval</key>\n${emitIntervalDict(intervals[0])}`
    : `<key>StartCalendarInterval</key>\n<array>\n${intervals.map(emitIntervalDict).join('\n')}\n</array>`;
  const label = jobLabel(handle);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${escapeXml(label)}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>${escapeXml(wrapperPath)}</string>
    <string>${escapeXml(handle)}</string>
  </array>
  <key>RunAtLoad</key>
  <true/>
  ${intervalKey}
</dict>
</plist>
`;
}

function wrapperPath() {
  return join(process.env.CLAUDE_PLUGIN_ROOT || '', 'templates', 'launchd-wrapper.sh');
}

export function install(handle) {
  const item = readByHandle(handle);
  if (!item) throw new Error(`unknown handle: ${handle}`);
  if (item.archived) return;
  const fireVia = getField(item.fields, 'fire_via') ?? [];
  if (!fireVia.includes('os')) return;
  const due = getField(item.fields, 'due');
  if (!due) throw new Error(`reminder ${handle} has no due`);
  const recurrence = getField(item.fields, 'recurrence');
  ensureDir(launchdDir());
  const plist = renderPlist({
    handle,
    due,
    recurrence,
    wrapperPath: wrapperPath(),
  });
  const target = plistPath(handle);
  writeFileSync(target, plist);
  if (process.env.NOTABLY_SKIP_LAUNCHCTL) return;
  ensureDir(userLaunchAgentsDir());
  const link = symlinkPath(handle);
  try {
    if (existsSync(link) || isBrokenSymlink(link)) unlinkSync(link);
  } catch { /* tolerate */ }
  symlinkSync(target, link);
  spawnSync('launchctl', ['unload', link], { stdio: 'ignore' });
  spawnSync('launchctl', ['load', link], { stdio: 'ignore' });
}

function isBrokenSymlink(p) {
  try {
    readlinkSync(p);
    try { statSync(p); return false; } catch { return true; }
  } catch { return false; }
}

export function teardown(handle) {
  if (!process.env.NOTABLY_SKIP_LAUNCHCTL) {
    const link = symlinkPath(handle);
    if (existsSync(link) || isBrokenSymlink(link)) {
      spawnSync('launchctl', ['unload', link], { stdio: 'ignore' });
      try { unlinkSync(link); } catch { /* tolerate */ }
    }
  }
  const target = plistPath(handle);
  if (existsSync(target)) {
    try { unlinkSync(target); } catch { /* tolerate */ }
  }
}

export function snoozeRewrite(handle, wakeAt) {
  const item = readByHandle(handle);
  if (!item) throw new Error(`unknown handle: ${handle}`);
  const fireVia = getField(item.fields, 'fire_via') ?? [];
  if (!fireVia.includes('os')) return;
  const plist = renderPlist({
    handle,
    due: wakeAt,
    recurrence: undefined,
    wrapperPath: wrapperPath(),
  });
  const target = plistPath(handle);
  writeFileSync(target, plist);
  if (process.env.NOTABLY_SKIP_LAUNCHCTL) return;
  const link = symlinkPath(handle);
  if (existsSync(link) || isBrokenSymlink(link)) {
    spawnSync('launchctl', ['unload', link], { stdio: 'ignore' });
    try { unlinkSync(link); } catch { /* tolerate */ }
  }
  symlinkSync(target, link);
  spawnSync('launchctl', ['load', link], { stdio: 'ignore' });
}
