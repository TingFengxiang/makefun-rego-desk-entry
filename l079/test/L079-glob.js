import assert from 'node:assert/strict';
import { test } from 'node:test';
import examples from '../examples/L079-glob.json' with { type: 'json' };
import { compileGlob } from '../src/builtins/glob.js';
import { rego } from '../src/index.js';

const MATCH = 'x = glob.match(input.pattern, input.delimiters, input.value)';
const QUOTE = 'x = glob.quote_meta(input.value)';

function evaluate(query, input, strict = true) {
  return rego({ query, input: JSON.stringify(input), strict });
}

function match(pattern, delimiters, value) {
  return JSON.parse(evaluate(MATCH, { pattern, delimiters, value }))[0].bindings.x;
}

function quote(value) {
  return JSON.parse(evaluate(QUOTE, { value }))[0].bindings.x;
}

test('single and super wildcards with dot, colon, and slash delimiters', () => {
  for (const separator of ['.', ':', '/']) {
    const delimiters = [separator];
    const value = ['a', 'b', 'c'].join(separator);
    assert.equal(match('*', delimiters, value), false);
    assert.equal(match('**', delimiters, value), true);
    assert.equal(match(`*${separator}*${separator}*`, delimiters, value), true);
  }
  assert.equal(match('*?*', ['.', '/'], 'a/b'), false);
  assert.equal(match('**/x', ['/'], 'x'), false);
  assert.equal(match('a/**/b', ['/'], 'a//b'), true);
});

test('OPA uses a default dot for an empty array and no delimiter for null', () => {
  assert.equal(match('*', [], 'foo.bar'), false);
  assert.equal(match('*', null, 'foo.bar'), true);
  assert.equal(match('?', [], '.'), false);
  assert.equal(match('?', null, '.'), true);
});

test('multi-character delimiters are matched at the current position', () => {
  assert.equal(match('*', ['::'], 'a:b'), true);
  assert.equal(match('*', ['::'], 'a::b'), false);
  assert.equal(match('**', ['::'], 'a::b'), true);
  assert.equal(match('*::*', ['::'], 'a::b'), true);
  assert.equal(match('?:', ['::'], '::'), false);
  assert.equal(match(':?', ['::'], '::'), true);
  assert.equal(match('?x', ['🦊x'], '🦊x'), false);
});

test('wildcards consume Unicode code points', () => {
  assert.equal(match('?', [], '🦊'), true);
  assert.equal(match('??', [], '🦊'), false);
  assert.equal(match('?', [], 'e\u0301'), false);
  assert.equal(match('*🦊', [], '🐈🦊'), true);
  assert.equal(match('?', ['🦊'], '🦊'), false);
  assert.equal(match('*', [], 'a\nb'), true);
});

test('character lists, ranges, negation, and class escapes', () => {
  assert.equal(match('[a-c]', [], 'b'), true);
  assert.equal(match('[^a-c]', [], 'b'), false);
  assert.equal(match('[!a-c]', [], 'd'), true);
  assert.equal(match('[🐈-🐎]', [], '🐌'), true);
  assert.equal(match('[]a]', [], ']'), true);
  assert.equal(match('[^]]', [], ']'), false);
  assert.equal(match('[\\]]', [], ']'), true);
  assert.equal(match('[a\\-c]', [], '-'), true);
  assert.equal(match('[\\!a]', [], '!'), true);
  assert.equal(match('[a!]', [], '!'), true);
  assert.equal(match('[.]', ['.'], '.'), true);
  assert.equal(match('[!x]', [], ''), false);
});

test('alternatives may be nested, include other matchers, or be empty', () => {
  const pattern = 'a{b*,{c?,[de]},}z';
  for (const value of ['ab123z', 'ac🦊z', 'adz', 'aez', 'az']) {
    assert.equal(match(pattern, ['.'], value), true, value);
  }
  assert.equal(match(pattern, ['.'], 'ab.123z'), false);
  assert.equal(match('{a,ab}c', [], 'abc'), true);
  assert.equal(match('{a\\,b,c}', [], 'a,b'), true);
  assert.equal(match('a,b', [], 'a,b'), true);
});

test('matches are anchored, and only patterns that allow empty text match it', () => {
  assert.equal(match('', [], ''), true);
  assert.equal(match('', [], 'x'), false);
  assert.equal(match('*', [], ''), true);
  assert.equal(match('?', [], ''), false);
  assert.equal(match('a', [], 'a\n'), false);
  assert.equal(match('a', [], 'ba'), false);
  assert.equal(match('\\a\\*\\?\\{\\}\\[\\]\\\\', [], 'a*?{}[]\\'), true);
});

test('quote_meta escapes standalone metacharacters and round-trips as a pattern', () => {
  const plain = 'plain!^,-/🦊';
  const special = '*?[]{}\\';
  assert.equal(quote(plain), plain);
  assert.equal(quote(''), '');
  assert.equal(quote(special), '\\*\\?\\[\\]\\{\\}\\\\');
  assert.equal(match(quote(plain + special), ['/'], plain + special), true);
});

test('wrong operands report exact evaluation errors', () => {
  const cases = [
    [MATCH, { pattern: 1, delimiters: [], value: '' }, 'glob.match: operand 1 must be string but got number'],
    [MATCH, { pattern: '*', delimiters: {}, value: '' }, 'glob.match: operand 2 must be array of strings but got object'],
    [MATCH, { pattern: '*', delimiters: ['.', 1], value: '' },
      'glob.match: operand 2 must be array of strings but got array containing number'],
    [MATCH, { pattern: '*', delimiters: [], value: true }, 'glob.match: operand 3 must be string but got boolean'],
    [QUOTE, { value: [] }, 'glob.quote_meta: operand 1 must be string but got array'],
  ];
  for (const [query, input, message] of cases) {
    assert.throws(() => evaluate(query, input), { name: 'RegoError', code: 'eval_type_error', message });
  }
});

test('malformed patterns raise exact syntax errors even when a prefix cannot match', () => {
  const cases = [
    ['[abc', 4, 'unexpected end of input'],
    ['{a,b', 4, 'unclosed `{`'],
    ['a\\', 2, 'trailing backslash'],
    ['[]', 2, 'could not parse range'],
    ['[!]', 3, 'could not parse range'],
    ['[c-a]', 5, 'range hi character is less than lo'],
    ['[a-cx]', 5, 'expected close range character'],
    ['🦊{a', 6, 'unclosed `{`'],
    ['{a,b}}', 6, 'unexpected `}`'],
  ];
  for (const [pattern, offset, reason] of cases) {
    const input = { pattern, delimiters: [], value: 'z' };
    assert.throws(() => evaluate(MATCH, input), {
      name: 'RegoError', code: 'eval_builtin_error', message: `glob.match: glob: syntax error at ${offset}: ${reason}`,
    });
    assert.equal(evaluate(MATCH, input, false), '[]');
  }
});

test('compileGlob accepts explicit delimiters and can be reused', () => {
  const delimiters = ['.'];
  const glob = compileGlob('*', delimiters);
  delimiters[0] = ':';
  assert.equal(glob.test('foo.bar'), false);
  assert.equal(glob.test('foo:bar'), true);
  assert.equal(compileGlob('*', []).test('foo.bar'), true);
});

test('compilation and matching handle deep groups and overlapping states iteratively', () => {
  const depth = 4000;
  const nested = compileGlob('{'.repeat(depth) + 'a' + '}'.repeat(depth), []);
  const overlapping = compileGlob('{a,aa,*}'.repeat(30) + 'b', []);
  assert.equal(nested.test('a'), true);
  assert.equal(overlapping.test('a'.repeat(120)), false);
});

for (const { id, note, modules, data, input, query, strict, expect } of examples) {
  test(`${id} ${note}`, () => {
    const rows = JSON.parse(rego({ modules, data, input, query, strict }));
    // The fixture's result field lists bindings and omits the expression values.
    assert.deepEqual(rows.map((row) => row.bindings ?? {}), expect.result);
  });
}
