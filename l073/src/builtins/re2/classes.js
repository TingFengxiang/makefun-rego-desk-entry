import { folded, unicodeClass } from './unicode.js';

const between = (lo, hi) => rune => rune >= lo && rune <= hi;
const digit = between(48, 57);
const upper = between(65, 90);
const lower = between(97, 122);
const alpha = rune => upper(rune) || lower(rune);
const alnum = rune => alpha(rune) || digit(rune);
export const word = rune => alnum(rune) || rune === 95;

const posix = new Map(Object.entries({
  alnum, alpha, ascii: between(0, 127), blank: r => r === 9 || r === 32,
  cntrl: r => r < 32 || r === 127, digit, graph: between(33, 126), lower, print: between(32, 126),
  punct: r => r >= 33 && r <= 126 && !alnum(r), space: r => r === 32 || (r >= 9 && r <= 13),
  upper, word, xdigit: r => digit(r) || (r >= 65 && r <= 70) || (r >= 97 && r <= 102),
}));
const perl = new Map(Object.entries({ d: digit, w: word, s: r => r === 32 || r === 9 || r === 10 || r === 12 || r === 13 }));
const negate = test => rune => !test(rune);
const badRange = 'invalid character class range';
const invalidEscape = 'invalid escape sequence';
const isOctal = ch => ch >= '0' && ch <= '7';
const hexDigit = ch => /^[0-9A-Fa-f]$/.test(ch);

function hexEscape(s, start) {
  if (!s.eat('{')) {
    const first = s.take();
    const last = s.take();
    if (!hexDigit(first) || !hexDigit(last)) s.fail(invalidEscape, start);
    return Number.parseInt(first + last, 16);
  }
  let value = 0;
  let digits = 0;
  for (;;) {
    const ch = s.take();
    if (ch === '}' && digits > 0) return value;
    if (!hexDigit(ch)) s.fail(invalidEscape, start);
    value = 16 * value + Number.parseInt(ch, 16);
    if (value > 0x10ffff) s.fail(invalidEscape, start);
    digits++;
  }
}

const controls = new Map(Object.entries({ a: 7, f: 12, n: 10, r: 13, t: 9, v: 11 }));

// Go reserves a single nonzero octal digit for unsupported backreferences.
function escapedRune(s, start, ch) {
  if (ch === '') s.fail('trailing backslash at end of expression', s.pos);
  if (ch === 'x') return hexEscape(s, start);
  if (controls.has(ch)) return controls.get(ch);
  if (isOctal(ch) && (ch === '0' || isOctal(s.source[s.pos]))) {
    let digits = ch;
    while (digits.length < 3 && isOctal(s.source[s.pos])) digits += s.take();
    return Number.parseInt(digits, 8);
  }
  if (ch.codePointAt(0) < 128 && !alnum(ch.codePointAt(0))) return ch.codePointAt(0);
  s.fail(invalidEscape, start);
}

function signed(test, negative, insensitive) {
  const accepts = folded(test, insensitive);
  return negative ? negate(accepts) : accepts;
}

function property(s, start, negative, insensitive) {
  let name = s.take();
  if (name === '{') {
    const end = s.source.indexOf('}', s.pos);
    if (end < 0) s.fail(badRange, start, s.source.length);
    name = s.source.slice(s.pos, end);
    s.pos = end + 1;
  }
  if (name.startsWith('^')) {
    name = name.slice(1);
    negative = !negative;
  }
  const test = unicodeClass(name);
  if (!test) s.fail(badRange, start);
  return signed(test, negative, insensitive);
}

function escapedClass(s, start, ch, insensitive) {
  if (ch === 'p' || ch === 'P') return property(s, start, ch === 'P', insensitive);
  const test = perl.get(ch.toLowerCase());
  if (test) return signed(test, ch !== ch.toLowerCase(), insensitive);
  return null;
}

function namedClass(s, insensitive) {
  const start = s.pos;
  if (!s.source.startsWith('[:', start)) return null;
  const end = s.source.indexOf(':]', start + 2);
  if (end < 0) return null;
  s.pos += 2;
  const negative = s.eat('^');
  const name = s.source.slice(s.pos, end);
  s.pos = end + 2;
  const test = posix.get(name);
  if (!test) s.fail(badRange, start);
  return signed(test, negative, insensitive);
}

function classMember(s, start, insensitive) {
  const named = namedClass(s, insensitive);
  if (named) return named;
  const first = s.pos;
  let ch = s.take();
  let lo;
  if (ch === '\\') {
    ch = s.take();
    const set = escapedClass(s, first, ch, insensitive);
    if (set) return set;
    lo = escapedRune(s, first, ch);
  } else {
    lo = ch.codePointAt(0);
  }
  let hi = lo;
  if (!s.source.startsWith('-]', s.pos) && s.eat('-')) {
    if (s.pos === s.source.length) s.fail('missing closing ]', start);
    const last = s.pos;
    hi = s.eat('\\') ? escapedRune(s, last, s.take()) : s.take().codePointAt(0);
    if (hi < lo) s.fail(badRange, first);
  }
  return folded(between(lo, hi), insensitive);
}

export function bracket(s, start, insensitive) {
  const negative = s.eat('^');
  const tests = [];
  do {
    if (s.pos === s.source.length) s.fail('missing closing ]', start);
    tests.push(classMember(s, start, insensitive));
  } while (!s.eat(']'));
  const union = r => tests.some(test => test(r));
  return negative ? negate(union) : union;
}

export function literal(rune, insensitive) {
  return folded(r => r === rune, insensitive);
}

export function escapeTest(s, start, ch, insensitive) {
  return escapedClass(s, start, ch, insensitive) ?? literal(escapedRune(s, start, ch), insensitive);
}
