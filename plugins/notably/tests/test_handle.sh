#!/bin/bash
# Tests for handle minting, lookup, and concurrent locking.

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
source "$SCRIPT_DIR/lib/harness.sh"

cd "$PLUGIN_ROOT"

with_temp_home

test_mint_returns_valid_handle() {
  NOTABLY_HOME="$NOTABLY_HOME" node --input-type=module -e "
import { mint } from './lib/node/handle.mjs';
const h = mint({ path: 'todos/test.md', archived: false });
if (!/^nt-[0-9a-v]{4}\$/.test(h)) {
  process.stderr.write('bad handle: ' + h + '\n');
  process.exit(1);
}
"
}

test_mint_stores_in_index() {
  NOTABLY_HOME="$NOTABLY_HOME" node --input-type=module -e "
import { mint } from './lib/node/handle.mjs';
import { readIndex } from './lib/node/index.mjs';
const h = mint({ path: 'todos/foo.md', archived: false });
const idx = readIndex();
if (!idx[h] || idx[h].path !== 'todos/foo.md') {
  process.stderr.write('index missing entry: ' + JSON.stringify(idx) + '\n');
  process.exit(1);
}
"
}

test_mint_avoids_collision() {
  NOTABLY_HOME="$NOTABLY_HOME" node --input-type=module -e "
import { mint } from './lib/node/handle.mjs';
const seen = new Set();
for (let i = 0; i < 50; i++) {
  const h = mint({ path: 'todos/t' + i + '.md', archived: false });
  if (seen.has(h)) {
    process.stderr.write('duplicate handle minted: ' + h + '\n');
    process.exit(1);
  }
  seen.add(h);
}
"
}

test_resolve_returns_entry() {
  NOTABLY_HOME="$NOTABLY_HOME" node --input-type=module -e "
import { mint, resolve } from './lib/node/handle.mjs';
const h = mint({ path: 'notes/sample.md', archived: false });
const e = resolve(h);
if (!e || e.path !== 'notes/sample.md' || e.archived) {
  process.stderr.write('bad resolve: ' + JSON.stringify(e) + '\n');
  process.exit(1);
}
const missing = resolve('nt-zzzz');
if (missing !== null) {
  process.stderr.write('expected null for unknown handle\n');
  process.exit(1);
}
"
}

test_invalid_handle_returns_null() {
  NOTABLY_HOME="$NOTABLY_HOME" node --input-type=module -e "
import { resolve } from './lib/node/handle.mjs';
if (resolve('garbage') !== null) process.exit(1);
if (resolve('nt-XYZ!') !== null) process.exit(1);
"
}

test_concurrent_mints_are_unique() {
  # Spawn 20 parallel minting processes and assert all handles are distinct.
  local outdir
  outdir="$(mktemp -d)"
  for i in $(seq 1 20); do
    NOTABLY_HOME="$NOTABLY_HOME" node --input-type=module -e "
import { mint } from './lib/node/handle.mjs';
console.log(mint({ path: 'todos/c$i.md', archived: false }));
" > "$outdir/$i.out" 2>/dev/null &
  done
  wait
  local count distinct
  count=$(cat "$outdir"/*.out | wc -l | tr -d ' ')
  distinct=$(cat "$outdir"/*.out | sort -u | wc -l | tr -d ' ')
  rm -rf "$outdir"
  if [[ "$count" != "20" ]] || [[ "$distinct" != "20" ]]; then
    echo "count=$count distinct=$distinct" >&2
    return 1
  fi
}

echo "test_handle.sh"
run_test "mint returns valid handle" test_mint_returns_valid_handle
run_test "mint stores in index" test_mint_stores_in_index
run_test "mint avoids collision over 50 iters" test_mint_avoids_collision
run_test "resolve returns entry and null for unknown" test_resolve_returns_entry
run_test "invalid handle string returns null" test_invalid_handle_returns_null
run_test "concurrent mints are unique" test_concurrent_mints_are_unique

report
