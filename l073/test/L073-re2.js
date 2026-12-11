import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego, RegoError } from '../src/index.js';
import { compileRegex } from '../src/builtins/re2.js';

function query(call, input, strict = true) {
  return JSON.parse(rego({ query: 'x := ' + call, input: JSON.stringify(input), strict }));
}

const match = (pattern, value) => query('regex.match(input[0], input[1])', [pattern, value])[0].bindings.x;
const spans = (pattern, text, from) => compileRegex(pattern).exec(text, from)?.groups;
const raw = String.raw;

test('regex.is_valid accepts valid syntax and returns false for malformed patterns and non-strings', () => {
  const valid = value => query('regex.is_valid(input)', value)[0].bindings.x;
  for (const value of ['', '(?:a|b)', '(?P<word>[[:alpha:]]+)']) assert.equal(valid(value), true);
  for (const value of ['++', '(?!)', raw`\1`, 10, {}, [], false, null]) assert.equal(valid(value), false);
});

test('regex.match checks operands in order before compiling', () => {
  for (const [args, message] of [
    [[3, {}], 'operand 1 must be string but got number'],
    [['(', {}], 'operand 2 must be string but got object'],
  ]) {
    const call = 'regex.match(input[0], input[1])';
    assert.throws(() => query(call, args), { name: 'RegoError', code: 'eval_type_error', message: 'regex.match: ' + message });
    assert.deepEqual(query(call, args, false), []);
  }
});

test('unanchored and empty matches, absolute and multiline anchors, ASCII word boundaries', () => {
  for (const [pattern, value, want] of [
    ['foo', 'xfood', true], ['foo', 'food', true], ['^foo$', 'foo\n', false], ['^$', '', true],
    ['^$', 'x', false], ['', 'x', true], [raw`\Afoo\z`, 'foo', true], [raw`\Afoo\z`, 'xfoo', false],
    ['(?m)^foo$', 'x\nfoo\ny', true], ['^.$', '\n', false], ['^.$', '\r', true], ['(?s)^.$', '\n', true],
    [raw`\babc\b`, 'éabc!', true], [raw`\babc\b`, '_abc', false], [raw`\B\z`, 'é', true],
  ]) assert.equal(match(pattern, value), want, JSON.stringify([pattern, value]));
});

test('bracket expressions combine ranges, POSIX and Perl classes, and literal delimiters', () => {
  for (const [pattern, value, want] of [
    ['^[]a-]+$', ']a-', true], ['^[^-a]+$', 'b-', false], [raw`^[\d[:upper:]_]+$`, 'A8_', true],
    ['^[[:alpha:]]$', 'é', false], ['[[:^xdigit:]]', 'F4g', true], ['[[:punct:]]', '_', true],
    ['[[:space:]]', '\v', true], [raw`\s`, '\v', false], [raw`^[\D]+$`, '名𐐀', true],
    [raw`\w`, '٣', false], [raw`^[\x{1F600}-\x{1F607}]$`, '😄', true],
  ]) assert.equal(match(pattern, value), want, pattern);
});

test('Go octal, hex, control and quoted escapes consume the right number of runes', () => {
  assert.equal(match(raw`^\0\12\101\x42\x{1F30D}\a\v\f\r\t$`, '\0\nAB🌍\x07\v\f\r\t'), true);
  assert.equal(match(raw`^\Q[.*]\E+$`, '[.*]]]'), true);
  assert.equal(match(raw`^\Q(a|b)$`, '(a|b)$'), true);
  assert.equal(match(raw`^a\_\+\.$`, 'a_+.'), true);
  assert.equal(match('^x{01}{,2}{3,x}$', 'x{01}{,2}{3,x}'), true);
});

test('alternation preference survives later failure and a search always prefers the earliest start', () => {
  assert.deepEqual(spans('a|ab', 'xxab'), [[2, 3]]);
  assert.deepEqual(spans('ab|a', 'xxab'), [[2, 4]]);
  assert.deepEqual(spans('(ab|a)b', 'ab'), [[0, 2], [0, 1]]);
  assert.deepEqual(spans('b|a.*z', 'abz'), [[0, 3]]);
  assert.deepEqual(spans('a(|b)c', 'abc'), [[0, 3], [1, 2]]);
});

test('greedy, lazy and counted repetitions retain the preferred captures', () => {
  for (const [pattern, want] of [
    ['(a+)(a+)', [[0, 4], [0, 3], [3, 4]]],
    ['(a+?)(a+?)', [[0, 2], [0, 1], [1, 2]]],
    ['(a{1,3}?)(a{2})', [[0, 3], [0, 1], [1, 3]]],
    ['(a{2,})(a?)', [[0, 4], [0, 4], [4, 4]]],
    ['(a??)', [[0, 0], [0, 0]]],
    ['(?U)(a+?)(a+)', [[0, 4], [0, 3], [3, 4]]],
  ]) assert.deepEqual(spans(pattern, 'aaaa'), want, pattern);
});

test('empty iterations, repeated groups and groups that never participated', () => {
  assert.deepEqual(spans('(a?)*', 'bbb'), [[0, 0], [0, 0]]);
  assert.deepEqual(spans('(a?)*?', 'bbb'), [[0, 0], [-1, -1]]);
  assert.deepEqual(spans('(?:(a)|(b))+', 'ab'), [[0, 2], [0, 1], [1, 2]]);
  assert.deepEqual(spans('(a){0}(b?)', 'a'), [[0, 0], [-1, -1], [0, 0]]);
  assert.deepEqual(spans('((?:a|)*)b', 'b'), [[0, 1], [0, 0]]);
});

test('exec reports code-point offsets, preserves anchor context at from, and can be reused', () => {
  const re = compileRegex('(?P<first>😀)(?<rest>.)?');
  assert.deepEqual(re.names, ['', 'first', 'rest']);
  assert.deepEqual(re.exec('😀x😀', 1), { match: [2, 3], groups: [[2, 3], [2, 3], [-1, -1]] });
  assert.deepEqual(re.exec('z😀文'), { match: [1, 3], groups: [[1, 3], [1, 2], [2, 3]] });
  assert.equal(re.exec('abc'), null);
  assert.deepEqual(spans(raw`\b`, 'aab', 1), [[3, 3]]);
  assert.deepEqual(spans('(?m)^', 'a\nb', 1), [[2, 2]]);
  assert.equal(compileRegex('^b').exec('ab', 1), null);
  assert.deepEqual(spans('', '😀', 1), [[1, 1]]);
  assert.equal(compileRegex('').exec('😀', 2), null);
  assert.deepEqual(spans('.', '😀b', 0.5), [[1, 2]]);
});

test('inline flag changes are scoped to their group and carry through later alternatives', () => {
  assert.equal(match('^a(?i:b(?-i:c))d$', 'aBcd'), true);
  assert.equal(match('^a(?i:b(?-i:c))d$', 'aBcD'), false);
  assert.equal(match('^(?:(?i)a|b)c$', 'Bc'), true);
  assert.equal(match('^(?:(?i)a|b)c$', 'BC'), false);
  assert.equal(match('(?ms:^x.*z$)', 'a\nx\ny\nz\nb'), true);
});

test('Unicode classes and simple folds cover whole orbits without full case expansion', () => {
  for (const [pattern, value, want] of [
    ['(?i)^kſΣ$', 'KSς', true], ['(?i)^ß$', 'ẞ', true], ['(?i)^ß$', 'SS', false], ['(?i)^i$', 'ı', false],
    ['(?i)^i$', 'İ', false], ['(?i)^𐐀$', '𐐨', true], ['(?i)^[a-z]+$', 'ſK', true],
    ['(?i)^[^K]$', 'K', false], ['(?i)^[[:^upper:]]$', 'ſ', false], [raw`(?i)^\W$`, 'K', false],
    [raw`^\p{Greek}+\p{Nd}$`, 'Σς٣', true], [raw`^\P{Latin}$`, 'λ', true], [raw`^\p{^L}$`, '😀', true],
    [raw`(?i)^\p{Lu}$`, 'ß', true], [raw`^\pL+$`, 'é名', true], [raw`^\p{Any}$`, '\n', true],
  ]) assert.equal(match(pattern, value), want, JSON.stringify([pattern, value]));
});

test('nested repeat counts and expression limits are checked before expanding the program', () => {
  assert.equal(compileRegex('(?:a{10}){100}').exec('a'.repeat(999)), null);
  for (const [pattern, reason] of [
    ['('.repeat(1000) + 'x' + ')'.repeat(1000), 'expression nests too deeply'],
    ['(?:' + 'a'.repeat(4000) + '){1000}', 'expression too large'],
  ]) {
    assert.throws(() => compileRegex(pattern), { name: 'RegoError', message: 'error parsing regexp: ' + reason + ': `' + pattern + '`' });
  }
});

test('ambiguous repetitions finish a long unsuccessful search and preserve a fallback match', () => {
  const text = 'a'.repeat(15000);
  assert.equal(compileRegex('(?:aa|a)*b').exec(text), null);
  assert.deepEqual(spans('(?:aa|a)*b|a', text), [[0, 1]]);
});

test('invalid patterns carry the exact Go error, with the builtin prefix only at the call site', () => {
  for (const [pattern, reason, fragment] of [
    [raw`(a)\1`, 'invalid escape sequence', raw`\1`], [raw`\u1234`, 'invalid escape sequence', raw`\u`],
    ['(?=a)', 'invalid or unsupported Perl syntax', '(?='], ['(?<!a)', 'invalid named capture', '(?<!a)'],
    ['(?P<>x)', 'invalid named capture', '(?P<>'], ['(?i-)', 'invalid or unsupported Perl syntax', '(?i-)'],
    ['*?', 'missing argument to repetition operator', '*?'], ['a*?+', 'invalid nested repetition operator', '*?+'],
    ['a{3,2}', 'invalid repeat count', '{3,2}'], ['a{1001}', 'invalid repeat count', '{1001}'],
    ['(a{501}){2}?', 'invalid repeat count', '{2}?'], ['abc(def', 'missing closing )', 'abc(def'],
    ['ab)c', 'unexpected )', 'ab)c'], ['$^[[[', 'missing closing ]', '[[['], ['a[z-a]', 'invalid character class range', 'z-a'],
    ['[[:typo:]]', 'invalid character class range', '[:typo:]'], ['\\', 'trailing backslash at end of expression', ''],
    [raw`\p{Emoji}`, 'invalid character class range', raw`\p{Emoji}`], [raw`\x{12z}`, 'invalid escape sequence', raw`\x{12z`],
  ]) {
    const message = 'error parsing regexp: ' + reason + ': `' + fragment + '`';
    assert.throws(() => compileRegex(pattern), err => err instanceof RegoError && err.message === message);
    assert.throws(() => match(pattern, ''), { name: 'RegoError', code: 'eval_builtin_error', message: 'regex.match: ' + message });
    assert.equal(query('regex.is_valid(input)', pattern)[0].bindings.x, false);
  }
});
