import { CODES, regoError } from '../core/errors.js';
import { parseJSON, JsonSyntaxError } from '../core/json.js';
import { num } from '../core/number.js';
import { lexemeOf } from '../core/registry.js';
import { KEYWORDS, PUNCTUATION } from '../core/syntax.js';

const WORD = /[a-zA-Z_][a-zA-Z0-9_]*/y;
const NUMBER = /(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;
const QUOTED = /"(?:[^"\\\x00-\x1f]|\\[^\r\n])*"/y;
const WS = /[ \t\r\n]/;
const NUMBER_CONTINUATION = /[0-9eE]/;

class Scanner {
  constructor(source) {
    this.source = source;
    this.offset = 0;
    this.line = 1;
    this.col = 1;
    this.nl = false;
  }

  peek(n = 0) {
    return this.source[this.offset + n] ?? '';
  }

  mark() {
    return { start: this.offset, line: this.line, col: this.col, nl: this.nl };
  }

  advance(length = 1) {
    const end = this.offset + length;
    for (const ch of this.source.slice(this.offset, end)) {
      if (ch === '\n') {
        this.line++;
        this.col = 1;
      } else {
        this.col++;
      }
    }
    this.offset = end;
  }

  token(mark, type, value) {
    const end = this.offset;
    return { type, value, text: this.source.slice(mark.start, end), ...mark, end };
  }

  fail(message) {
    throw regoError(CODES.parse, message);
  }

  scan(pattern) {
    pattern.lastIndex = this.offset;
    const match = pattern.exec(this.source);
    if (match === null) return null;
    this.advance(match[0].length);
    return match[0];
  }

  skip(comments) {
    this.nl = false;
    for (;;) {
      const ch = this.peek();
      if (WS.test(ch)) {
        if (ch === '\n') this.nl = true;
        this.advance();
      } else if (ch === '#') {
        const { start, line, col } = this.mark();
        let end = this.source.indexOf('\n', start);
        if (end === -1) end = this.source.length;
        this.advance(end - start);
        const text = this.source.slice(start + 1, end).replace(/\r+$/, '');
        comments.push({ text, line, col });
      } else {
        return;
      }
    }
  }

  string(ch) {
    if (ch === '`') {
      const end = this.source.indexOf('`', this.offset + 1);
      if (end === -1) return this.fail('unterminated raw string');
      const value = this.source.slice(this.offset + 1, end).toWellFormed();
      this.advance(end + 1 - this.offset);
      return value;
    }
    const literal = this.scan(QUOTED);
    if (literal === null) return this.fail('invalid string literal');
    try {
      return parseJSON(literal);
    } catch (err) {
      if (!(err instanceof JsonSyntaxError)) throw err;
      return this.fail('invalid string escape');
    }
  }

  next() {
    const mark = this.mark();
    const ch = this.peek();
    if (ch === '') return this.token(mark, 'eof', null);
    if (ch === '"' || ch === '`') return this.token(mark, 'string', this.string(ch));

    const word = this.scan(WORD);
    if (word !== null) return this.token(mark, KEYWORDS.includes(word) ? 'keyword' : 'ident', word);

    const number = this.scan(NUMBER);
    if (number !== null) {
      if (NUMBER_CONTINUATION.test(this.peek())) return this.fail('invalid number');
      return this.token(mark, 'number', num(number));
    }

    const punct = PUNCTUATION.find((candidate) => this.source.startsWith(candidate, this.offset));
    if (punct !== undefined) {
      this.advance(punct.length);
      return this.token(mark, 'punct', punct);
    }
    const lex = lexemeOf(ch);
    if (lex !== undefined) return lex(this);
    return this.fail(`unexpected character ${ch}`);
  }
}

export function tokenize(text) {
  const scanner = new Scanner(text);
  const tokens = [];
  const comments = [];
  for (;;) {
    scanner.skip(comments);
    const token = scanner.next();
    tokens.push(token);
    if (token.type === 'eof') return { tokens, comments };
  }
}
