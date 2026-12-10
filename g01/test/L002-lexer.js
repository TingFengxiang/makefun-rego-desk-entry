import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defineLexeme } from '../src/core/registry.js';
import { KEYWORDS, PUNCTUATION } from '../src/core/syntax.js';
import { tokenize } from '../src/lexer/lexer.js';

test('scans every keyword and punctuator, using longest matches', () => {
  const { tokens } = tokenize([...KEYWORDS, ...PUNCTUATION].join(' '));
  assert.deepEqual(tokens.slice(0, KEYWORDS.length).map(({ type, value }) => [type, value]),
    KEYWORDS.map((value) => ['keyword', value]));
  assert.deepEqual(tokens.slice(KEYWORDS.length, -1).map(({ type, value }) => [type, value]),
    PUNCTUATION.map((value) => ['punct', value]));
  assert.equal(tokens.at(-1).type, 'eof');
  assert.equal(tokens.at(-1).value, null);
});

test('distinguishes names, the minus token, and exact decimal and exponent texts', () => {
  const { tokens } = tokenize('abc_123 and or -1.50 123456789012345678900 5E-20 0e+8');
  assert.deepEqual(tokens.slice(0, 4).map(({ type, value }) => [type, value]),
    [['ident', 'abc_123'], ['ident', 'and'], ['ident', 'or'], ['punct', '-']]);
  const numbers = tokens.slice(4, -1);
  assert.deepEqual(numbers.map(({ value }) => value.text), ['1.50', '123456789012345678900', '5E-20', '0e+8']);
  assert.ok(numbers.every(({ value }) => Object.isFrozen(value)));
});

test('decodes all JSON string escape forms and normalizes lone surrogates', () => {
  const source = String.raw`"\"\\\/\b\f\n\r\t\uD83D\uDE00\uD800"`;
  const { tokens } = tokenize(source);
  assert.equal(tokens[0].value, '"\\/\b\f\n\r\t😀�');
  assert.equal(tokens[0].text, source);
});

test('raw strings preserve backslashes, CR, and line breaks', () => {
  const source = '`a\\n\r\n😀` true';
  const { tokens } = tokenize(source);
  assert.equal(tokens[0].value, 'a\\n\r\n😀');
  assert.deepEqual(tokens[1], {
    type: 'keyword', value: 'true', text: 'true', start: source.indexOf('true'), end: source.length,
    line: 2, col: 4, nl: false,
  });
});

test('keeps comments in order and records newline gaps and source offsets', () => {
  const input = '# METADATA\r\n input.if # inline\n\t[0]\n';
  const { tokens, comments } = tokenize(input);
  assert.deepEqual(comments, [{ text: ' METADATA', line: 1, col: 1 }, { text: ' inline', line: 2, col: 11 }]);
  assert.deepEqual(tokens.map((t) => [t.text, t.type, t.nl]),
    [['input', 'ident', true], ['.', 'punct', false], ['if', 'keyword', false],
      ['[', 'punct', true], ['0', 'number', false], [']', 'punct', false], ['', 'eof', true]]);
  for (const token of tokens) assert.equal(input.slice(token.start, token.end), token.text);
});

test('dispatches registered lexemes with scanner position helpers', () => {
  defineLexeme('$', (scanner) => {
    const start = scanner.mark();
    assert.equal(scanner.peek(), '$');
    scanner.advance();
    return scanner.token(start, 'template', ['demo']);
  });
  const { tokens } = tokenize(' \n$');
  assert.deepEqual(tokens[0], { type: 'template', value: ['demo'], text: '$', start: 2, end: 3, line: 2, col: 1, nl: true });
});

test('rejects malformed strings, numbers, and unknown characters', () => {
  for (const source of ['!', '@', 'é', '01', '1e', '1e+', '"bad\\v"', '"\\u123"', '"line\nend"', '`end']) {
    assert.throws(() => tokenize(source), { code: 'rego_parse_error' }, source);
  }
});
