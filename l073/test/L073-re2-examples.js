// The nine public OPA examples, including the output operands and query binding.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

const cases = [
  ['p := x if { __local0__ = data.num; regex.is_valid(__local0__, x) }', false],
  ['p := x if { regex.is_valid(`++`, x) }', false],
  ['p := x if { regex.is_valid(`.+`, x) }', true],
  [String.raw`p := regex.match("^[a-z]+\\[[0-9]+\\]$", "foo[1]")`, true],
  ['p := regex.match("^$", "")', true],
  ['p := regex.match("", "")', true],
  ['p := regex.match("", "x")', true],
  ['p := regex.match("^$", "something")', false],
  ['p := regex.match("$^[[[", "something")', undefined],
];

cases.forEach(([rule, expected], index) => {
  test('public L073-re2.ex' + (index + 1), () => {
    const query = 'data.generated.p = x';
    const modules = ['package generated\n' + rule];
    const rows = JSON.parse(rego({ query, modules, data: '{"num":10}' }));
    assert.deepEqual(rows, expected === undefined ? [] : [
      { bindings: { x: expected }, expressions: [{ text: query, value: true }] },
    ]);
  });
});
