# scripts/lib

Shared modules used by every permitcrab `.js` entrypoint. Loaded via
`require(path.join(__dirname, 'lib', '<name>'))` so each entrypoint resolves
its sibling `lib/` regardless of whether it is running from the plugin tree
or from the post-install copy under `~/.permitcrab/`.

## Contents

- `js-yaml.js` - vendored single-file build of [js-yaml](https://github.com/nodeca/js-yaml).
  Version pin: **4.1.0** (dist sha256
  `c738b0020702aa631abd8de23a902a3079d99d3060e44166955cb51f570881c4`).
  Sourced from `https://cdn.jsdelivr.net/npm/js-yaml@4.1.0/dist/js-yaml.js`.
  Upstream license: MIT, header preserved at the top of the file.
- `permissions.js` - YAML loading from SKILL.md frontmatter, glob compilation,
  allow evaluation, the engine safety rules, transcript scanning for
  `attributionSkill` (`findAttributionSkillInTranscript`), and skill name to
  SKILL.md path resolution across project / user / plugin scopes
  (`resolveSkillPath`).
- `io.js` - stdin JSON read, hook response emission.

## Why vendored

The plugin must work without network access and without writing under
`~/.npm/`. Vendoring `js-yaml` as a single dist file keeps the runtime
dependency-free. No other npm packages are vendored.

## Regex compilation note

`permissions.js` compiles user-supplied bash patterns with `new RegExp(p)`.
This is JavaScript / ECMA regex, not POSIX ERE. POSIX bracket expressions
like `[[:space:]]` or `[^[:space:]]` DO compile in ECMA - but they mean
something completely different. `[[:space:]]` is parsed as a character class
of the literal chars `[`, `:`, `s`, `p`, `a`, `c`, `e`, `]`, not the POSIX
whitespace class. This is more dangerous than a compile failure: the pattern
silently mismatches against real inputs instead of throwing. Use ECMA
shorthands instead - `\s` for whitespace, `\S` for non-whitespace, `\d` for
digits, `\w` for word chars.

## Upgrading js-yaml

1. Download `https://cdn.jsdelivr.net/npm/js-yaml@<version>/dist/js-yaml.js`.
2. Verify the MIT license header is still present at the top of the file.
3. Replace `js-yaml.js` here and update the version pin and sha256 above.
4. Confirm `yaml.load(text, { schema: yaml.FAILSAFE_SCHEMA })` still loads
   permission frontmatter correctly with the included tests.
