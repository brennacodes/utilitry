#!/usr/bin/env node
'use strict';

const {
  runSuite,
  assertEqual,
  assertThrows,
} = require('./_helpers');

const { parse, stringify } = require('../scripts/lib/frontmatter');

runSuite('frontmatter', [
  {
    name: 'block-array form round-trips all four required fields',
    fn() {
      const text = `---
name: anchoring on first solution
categories:
  - planning
  - review
tags:
  - bias
  - planning
applies_when:
  - starting a new task
  - reviewing a plan
---

body content here
`;
      const parsed = parse(text);
      assertEqual(parsed.fields.name, 'anchoring on first solution');
      assertEqual(parsed.fields.categories, ['planning', 'review']);
      assertEqual(parsed.fields.tags, ['bias', 'planning']);
      assertEqual(parsed.fields.applies_when, ['starting a new task', 'reviewing a plan']);
      const rebuilt = stringify(parsed.fields, parsed.body);
      const reparsed = parse(rebuilt);
      assertEqual(reparsed.fields, parsed.fields);
    },
  },
  {
    name: 'flow-array form parses tags: [a, b]',
    fn() {
      const text = `---
name: premature abstraction
categories: [code]
tags: [code, abstraction]
applies_when: [adding a second caller]
---
body
`;
      const parsed = parse(text);
      assertEqual(parsed.fields.name, 'premature abstraction');
      assertEqual(parsed.fields.categories, ['code']);
      assertEqual(parsed.fields.tags, ['code', 'abstraction']);
      assertEqual(parsed.fields.applies_when, ['adding a second caller']);
    },
  },
  {
    name: 'unterminated fence throws',
    fn() {
      const text = `---
name: broken
categories:
  - code
`;
      assertThrows(() => parse(text), /no closing fence/);
    },
  },
  {
    name: 'boolean scalar round-trips as a real boolean',
    fn() {
      const text = `---
name: example
user_intervention_required: true
flag_off: false
---

body
`;
      const parsed = parse(text);
      assertEqual(parsed.fields.user_intervention_required, true);
      assertEqual(parsed.fields.flag_off, false);
      const rebuilt = stringify(parsed.fields, parsed.body);
      const reparsed = parse(rebuilt);
      assertEqual(reparsed.fields.user_intervention_required, true);
      assertEqual(reparsed.fields.flag_off, false);
    },
  },
  {
    name: 'quoted "true" stays a string',
    fn() {
      const text = `---
name: example
literal_true: "true"
---

body
`;
      const parsed = parse(text);
      assertEqual(parsed.fields.literal_true, 'true');
    },
  },
]);
