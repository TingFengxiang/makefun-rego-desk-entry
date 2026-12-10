import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RegoError, rego } from '../src/index.js';

test('returns canonical text and defaults data to an empty object', () => {
  assert.equal(rego({ query: 'data' }), '[{"expressions":[{"text":"data","value":{}}]}]');
  assert.equal(rego({ query: 'input' }), '[]');
  assert.equal(rego({ query: 'input', input: 'null' }), '[{"expressions":[{"text":"input","value":null}]}]');
});

test('reads exact input and data without calling JSON.parse on their numbers', () => {
  assert.equal(rego({
    query: ' input.i ; data.d # comment',
    input: '{"i":120000000000000000000000000001}',
    data: '{"d":1.0e+9999,"unseen":null}',
  }), '[{"expressions":[{"text":"input.i","value":120000000000000000000000000001},{"text":"data.d","value":1.0e+9999}]}]');
});

test('captures a solitary false and filters false in a conjunction', () => {
  assert.equal(rego({ query: '(false)' }), '[{"expressions":[{"text":"(false)","value":false}]}]');
  assert.equal(rego({ query: 'false; true' }), '[]');
  assert.equal(rego({ query: 'input.enabled', input: '{"enabled":false}', strict: true }),
    '[{"expressions":[{"text":"input.enabled","value":false}]}]');
});

test('captures values and user bindings for each successful branch', () => {
  assert.equal(rego({ query: 'input[i]; i', input: '[9,false,0]' }),
    '[{"bindings":{"i":0},"expressions":[{"text":"input[i]","value":9},{"text":"i","value":0}]},' +
    '{"bindings":{"i":2},"expressions":[{"text":"input[i]","value":0},{"text":"i","value":2}]}]');
});

test('filters false during wildcard enumeration and preserves result multiplicity', () => {
  const row = '{"expressions":[{"text":"input[_]","value":"same"}]}';
  assert.equal(rego({ query: 'input[_]', input: '["same",false,"same"]' }), `[${row},${row}]`);
});

test('starts with a fresh input, data, package tree, and bindings on each call', () => {
  assert.equal(rego({ query: 'data.pkg', modules: ['package pkg'] }), '[{"expressions":[{"text":"data.pkg","value":{}}]}]');
  assert.equal(rego({ query: 'data.pkg' }), '[]');
  assert.equal(rego({ query: 'input[i]', input: '[true]' }),
    '[{"bindings":{"i":0},"expressions":[{"text":"input[i]","value":true}]}]');
  assert.equal(rego({ query: 'input[i]' }), '[]');
});

test('surfaces parse errors as RegoError records without a location', () => {
  for (const args of [{ query: 'input[' }, { query: 'true', modules: ['package'] }, { query: 'true;' }]) {
    assert.throws(() => rego(args), (err) => {
      assert.ok(err instanceof RegoError);
      assert.equal(err.name, 'RegoError');
      assert.equal(err.code, 'rego_parse_error');
      assert.deepEqual(err.errors, [{ code: err.code, message: err.message }]);
      return true;
    });
  }
});

test('surfaces the module compiler message and keeps later type checking deferred', () => {
  assert.throws(() => rego({ query: 'true', modules: ['package pkg\ninput := 1'] }), {
    code: 'rego_compile_error', message: 'rules must not shadow input (use a different rule name)',
  });
  assert.equal(rego({ query: 'unknown_function(1)' }), '[]');
});
