'use strict';

const fs = require('fs');
const path = require('path');
const record = require('../../scripts/lib/record');
const { rebuildAll } = require('../../scripts/lib/index-rebuild');

const TEMPLATE_PATH = path.resolve(
  __dirname,
  '..',
  '..',
  'skills',
  'capture',
  'templates',
  'blindspot.md.template',
);

const TEMPLATE_FIXTURE_PATH = path.resolve(__dirname, 'blindspot.md.template');

function readTemplate() {
  return fs.readFileSync(TEMPLATE_PATH, 'utf8');
}

function readTemplateFixture() {
  return fs.readFileSync(TEMPLATE_FIXTURE_PATH, 'utf8');
}

const FIXTURES = [
  {
    name: 'Anchoring On First Solution',
    fields: {
      categories: ['code', 'planning'],
      tags: ['refactor', 'dry'],
      applies_when: [
        'multiple viable approaches exist',
        'user pushes back on the chosen approach',
      ],
      user_intervention_required: false,
    },
    sections: {
      Behavior:
        'Agent commits to the first plausible approach and continues elaborating it instead of considering alternatives, even when the user signals doubt.',
      Signal:
        'The final implementation closely tracks the first sentence of the original plan with no enumerated alternatives in the working notes.',
      Mitigation:
        'Before implementing, list at least two structurally different approaches and state why one is preferred.',
    },
  },
  {
    name: 'Premature Abstraction',
    fields: {
      categories: ['code'],
      tags: ['refactor', 'design'],
      applies_when: ['adding a second similar component', 'duplicated code spotted'],
      user_intervention_required: false,
    },
    sections: {
      Behavior:
        'Agent introduces an abstraction layer the moment a second similar shape appears, before the variation space is clear.',
      Signal:
        'A generalized helper exists with exactly two call sites and configuration flags that map one-to-one to the call sites.',
      Mitigation:
        'Wait for three concrete uses before extracting a shared abstraction; tolerate duplication until the variation pattern is visible.',
    },
  },
  {
    name: 'Phantom Validation',
    fields: {
      categories: ['review', 'communication'],
      tags: ['claims', 'verification'],
      applies_when: [
        'reporting task completion',
        'summarizing test results without running them',
      ],
      user_intervention_required: true,
    },
    sections: {
      Behavior:
        'Agent claims that code was validated, tested, or reviewed without having actually run the tests or executed the verification step.',
      Signal:
        'The summary uses verification language ("verified", "confirmed", "tested") but no test run output appears in the transcript.',
      Mitigation:
        'State exactly which commands were run and quote their relevant output before claiming validation.',
    },
  },
];

function seed(home) {
  for (const fx of FIXTURES) {
    const slug = record.slugForName(fx.name);
    record.writeRecord(
      slug,
      { name: fx.name, ...fx.fields },
      fx.sections,
      home,
      { overwrite: true },
    );
  }
  rebuildAll(home);
  return FIXTURES.map((fx) => record.slugForName(fx.name));
}

module.exports = {
  seed,
  FIXTURES,
  TEMPLATE_PATH,
  TEMPLATE_FIXTURE_PATH,
  readTemplate,
  readTemplateFixture,
};
