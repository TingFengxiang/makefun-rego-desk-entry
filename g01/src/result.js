import { InternalError } from './core/errors.js';
import { compareStrings, isNumber, isObject, isSet } from './core/value.js';

function objectText(entries) {
  return `{${[...entries].sort(([left], [right]) => compareStrings(left, right))
    .map(([key, text]) => `${JSON.stringify(key)}:${text}`).join(',')}}`;
}

function goKeyText(key) {
  // OPA encodes a non-string key with Go's JSON encoder before using it as a string key.
  return jsonOf(key).replace(/[<>&\u2028\u2029]/g, (ch) =>
    `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

export function jsonOf(value) {
  if (isNumber(value)) return value.text;
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value) || isSet(value)) return `[${[...value].map(jsonOf).join(',')}]`;
  if (isObject(value)) {
    const entries = new Map();
    for (const [key, entry] of value) {
      entries.set(typeof key === 'string' ? key : goKeyText(key), jsonOf(entry));
    }
    return objectText(entries);
  }
  throw new InternalError('cannot serialize a non-Rego value');
}

function rowText({ bindings, expressions }) {
  const values = expressions.map(({ text, value }) => `{"text":${JSON.stringify(text)},"value":${jsonOf(value)}}`);
  const entries = [];
  if (bindings !== undefined) {
    const pairs = isObject(bindings) ? bindings.entries() : Object.entries(bindings);
    if (pairs.length > 0) entries.push(['bindings', objectText(pairs.map(([key, value]) => [key, jsonOf(value)]))]);
  }
  entries.push(['expressions', `[${values.join(',')}]`]);
  return objectText(entries);
}

export function resultSet(rows) {
  return `[${Array.from(rows, rowText).sort(compareStrings).join(',')}]`;
}
