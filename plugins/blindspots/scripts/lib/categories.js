'use strict';

const CATEGORIES = Object.freeze(['code', 'planning', 'review', 'debugging', 'communication']);

function isValidCategory(c) {
  return CATEGORIES.includes(c);
}

function invalidCategories(list) {
  if (!Array.isArray(list)) return [];
  return list.filter((c) => !isValidCategory(c));
}

module.exports = { CATEGORIES, isValidCategory, invalidCategories };
