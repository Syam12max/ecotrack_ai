const mongoose = require('mongoose');
const { badRequest } = require('./listQuery');

function onlyFields(body, allowedFields) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw badRequest('Request body must be an object');
  }
  const allowed = new Set(allowedFields);
  const unsupported = Object.keys(body).filter((key) => !allowed.has(key));
  if (unsupported.length) throw badRequest(`Unsupported field: ${unsupported[0]}`);
  return Object.fromEntries(Object.entries(body));
}

function parseObjectId(value, fieldName) {
  if (!mongoose.isValidObjectId(value)) throw badRequest(`${fieldName} is invalid`);
  return value;
}

function parseBoolean(value) {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return undefined;
}

function requireText(value, fieldName) {
  if (typeof value !== 'string' || !value.trim()) throw badRequest(`${fieldName} is required`);
  return value.trim();
}

function parseNumber(value, fieldName, { integer = false, minimum = -Infinity } = {}) {
  if ((typeof value !== 'number' && typeof value !== 'string') || (typeof value === 'string' && !value.trim())) {
    throw badRequest(`${fieldName} must be a ${integer ? 'integer' : 'number'}`);
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || (integer && !Number.isInteger(parsed)) || parsed < minimum) {
    throw badRequest(`${fieldName} must be a ${integer ? 'integer' : 'number'} no less than ${minimum}`);
  }
  return parsed;
}

module.exports = { onlyFields, parseObjectId, parseBoolean, requireText, parseNumber };
