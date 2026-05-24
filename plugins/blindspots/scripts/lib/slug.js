'use strict';

function slugify(name) {
  if (typeof name !== 'string') throw new TypeError('slugify expects a string');
  const trimmed = name.trim().toLowerCase();
  if (!trimmed) throw new Error('slugify: empty name');
  const replaced = trimmed
    .replace(/['"`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!replaced) throw new Error(`slugify: name "${name}" yields empty slug`);
  return replaced;
}

module.exports = { slugify };
