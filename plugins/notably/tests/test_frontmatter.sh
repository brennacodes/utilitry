#!/bin/bash
# Tests for lib/node/frontmatter.mjs.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
source "$SCRIPT_DIR/lib/harness.sh"

cd "$PLUGIN_ROOT"

test_parse_round_trip_preserves_order() {
  node --input-type=module -e "
import { parse, stringify } from './lib/node/frontmatter.mjs';
const sample = \`---
id: 01ARZ
handle: nt-a3f9
type: reminder
priority: high
fire_via: [sessionstart, os]
fired_history:
  - {at: 2026-05-11T09:00:00Z, via: os}
  - at: 2026-05-12T09:00:00Z
    via: schedule
blocked_by: []
---
body line one
body line two
\`;
const first = parse(sample);
const second = parse(stringify(first.fields, first.body));
if (JSON.stringify(first.fields) !== JSON.stringify(second.fields)) {
  process.stderr.write('round-trip drift: ' + JSON.stringify({first: first.fields, second: second.fields}) + '\n');
  process.exit(1);
}
if (first.body !== second.body) {
  process.stderr.write('body drift: ' + JSON.stringify({first: first.body, second: second.body}) + '\n');
  process.exit(1);
}
"
}

test_patch_adds_field_at_end() {
  node --input-type=module -e "
import { patch, parse, getField } from './lib/node/frontmatter.mjs';
const sample = \`---
handle: nt-a3f9
type: note
---
body
\`;
const patched = patch(sample, { tags: ['demo', 'test'] });
const { fields } = parse(patched);
if (getField(fields, 'tags').length !== 2) process.exit(1);
const last = fields[fields.length - 1][0];
if (last !== 'tags') {
  process.stderr.write('expected tags at end, got order: ' + fields.map(p => p[0]).join(',') + '\n');
  process.exit(1);
}
"
}

test_patch_preserves_unknown_keys() {
  node --input-type=module -e "
import { patch, parse, getField } from './lib/node/frontmatter.mjs';
const sample = \`---
handle: nt-a3f9
custom_user_field: kept
type: note
---
body
\`;
const patched = patch(sample, { type: 'todo' });
const { fields } = parse(patched);
if (getField(fields, 'custom_user_field') !== 'kept') {
  process.stderr.write('lost unknown key\n');
  process.exit(1);
}
if (getField(fields, 'type') !== 'todo') process.exit(1);
"
}

test_patch_deletes_with_undefined() {
  node --input-type=module -e "
import { patch, parse, getField } from './lib/node/frontmatter.mjs';
const sample = \`---
handle: nt-a3f9
wake_at: 2026-05-11T10:00:00Z
status: snoozed
---
body
\`;
const patched = patch(sample, { wake_at: undefined, status: 'active' });
const { fields } = parse(patched);
if (getField(fields, 'wake_at') !== undefined) process.exit(1);
if (getField(fields, 'status') !== 'active') process.exit(1);
"
}

test_parse_handles_empty_arrays() {
  node --input-type=module -e "
import { parse, getField } from './lib/node/frontmatter.mjs';
const sample = \`---
handle: nt-a3f9
blocked_by: []
tags: []
---
body
\`;
const { fields } = parse(sample);
const blocked = getField(fields, 'blocked_by');
if (!Array.isArray(blocked) || blocked.length !== 0) process.exit(1);
"
}

test_malformed_yaml_does_not_crash() {
  node --input-type=module -e "
import { parse } from './lib/node/frontmatter.mjs';
// Missing closing fence: parser treats whole file as body.
const sample = '---\nhandle: nt-a3f9\ntype: note\nbody without fence';
const result = parse(sample);
// Should not throw. Frontmatter empty, body = sample.
if (result.fields.length !== 0) process.exit(1);
"
}

test_handles_colon_in_scope_value() {
  node --input-type=module -e "
import { parse, stringify, getField } from './lib/node/frontmatter.mjs';
const sample = \`---
handle: nt-a3f9
scope: [personal, project:utilitry]
---
body
\`;
const { fields, body } = parse(sample);
const scope = getField(fields, 'scope');
if (scope[1] !== 'project:utilitry') {
  process.stderr.write('got: ' + JSON.stringify(scope) + '\n');
  process.exit(1);
}
const out = stringify(fields, body);
const { fields: re } = parse(out);
if (getField(re, 'scope')[1] !== 'project:utilitry') process.exit(1);
"
}

echo "test_frontmatter.sh"
run_test "round-trip preserves order" test_parse_round_trip_preserves_order
run_test "patch adds field at end" test_patch_adds_field_at_end
run_test "patch preserves unknown keys" test_patch_preserves_unknown_keys
run_test "patch deletes with undefined" test_patch_deletes_with_undefined
run_test "parse handles empty arrays" test_parse_handles_empty_arrays
run_test "malformed YAML does not crash" test_malformed_yaml_does_not_crash
run_test "handles colon in scope value" test_handles_colon_in_scope_value

report
