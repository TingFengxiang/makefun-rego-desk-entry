import assert from 'node:assert/strict';
import { test } from 'node:test';
import { num } from '../src/core/number.js';
import { arrayOf, objectOf, setOf } from '../src/core/value.js';
import { jsonOf, resultSet } from '../src/result.js';

test('serializes exact numbers, scalar escapes, and nested values', () => {
  assert.equal(jsonOf(arrayOf([num('123456789012345678901234567890'), num('1.0E-123456'), num('-0'), '\n😀', null, false])),
    '[123456789012345678901234567890,1.0E-123456,-0,"\\n😀",null,false]');
});

test('sorts canonical object keys by code point including numeric-looking names', () => {
  const obj = objectOf([['😀', num(3)], ['\uE000', true], ['2', 'two'], ['10', 'ten']]);
  assert.equal(jsonOf(obj), '{"10":"ten","2":"two","\uE000":true,"😀":3}');
});

test('emits sets in Rego order and uses exact equality for numeric members', () => {
  const value = setOf(['a', num('1.0'), false, num('-9'), num('1'), arrayOf(), objectOf(), setOf(), null]);
  assert.equal(jsonOf(value), '[null,false,-9,1.0,"a",[],{},[]]');
});

test('converts arbitrary object keys using OPA JSON key text', () => {
  const obj = objectOf([
    [true, 'boolean'], [num('1.0'), 'number'], [arrayOf(['<&>']), 'array'],
    [objectOf([['z', num('2.0')], ['a', null]]), 'object'],
  ]);
  const decoded = JSON.parse(jsonOf(obj));
  assert.deepEqual(decoded, {
    true: 'boolean', '1.0': 'number', '["\\u003c\\u0026\\u003e"]': 'array', '{"a":null,"z":2.0}': 'object',
  });
});

test('resolves object keys that map to the same JSON string by iteration order', () => {
  assert.equal(jsonOf(objectOf([['1', 'string'], [num('1'), 'number']])), '{"1":"string"}');
});

test('sorts rows, omits empty bindings and locations, and preserves expression order', () => {
  assert.equal(resultSet([
    { expressions: [{ text: 'b', value: true }, { text: 'a', value: num('1.00') }], bindings: {} },
    { expressions: [{ text: 'a', value: null, location: { row: 1 } }] },
    { expressions: [{ text: 'input[x]', value: true }], bindings: { x: 'key' } },
  ]), '[{"bindings":{"x":"key"},"expressions":[{"text":"input[x]","value":true}]},' +
    '{"expressions":[{"text":"a","value":null}]},{"expressions":[{"text":"b","value":true},{"text":"a","value":1.00}]}]');
  assert.equal(resultSet([]), '[]');
});
