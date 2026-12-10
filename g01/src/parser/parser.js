import { CODES, regoError } from '../core/errors.js';
import { num } from '../core/number.js';
import { syntaxOf } from '../core/registry.js';
import { ASSIGN, INFIX, ROOT_DOCUMENTS, TERM_POWER, UNIFY, tokenKey } from '../core/syntax.js';
import { tokenize } from '../lexer/lexer.js';
import { moduleOf } from './module.js';

const SCALARS = new Map([['true', true], ['false', false], ['null', null]]);
const scalar = (value, text) => ({ kind: 'Scalar', text, value });
const variable = (name, text = name) => ({ kind: 'Var', text, name });
const call = (fn, args, text, infix = null) => ({ kind: 'Call', text, fn, args, target: null, infix });

function asRef(term) {
  if (term.kind === 'Ref') return term;
  return { kind: 'Ref', text: term.text, head: term, path: [] };
}

function opCall(name, token, args, text) {
  const [head, ...path] = name.split('.');
  const fn = { kind: 'Ref', text: token.text, head: variable(head, token.text),
    path: path.map((segment) => scalar(segment, token.text)) };
  return call(fn, args, text, token.value);
}

class Parser {
  constructor(source) {
    this.source = source;
    const { tokens, comments } = tokenize(source);
    this.tokens = tokens;
    this.comments = comments;
    this.index = 0;
    this.wildcards = 0;
    this.logic = [];
  }

  peek(n = 0) {
    return this.tokens[this.index + n] ?? this.tokens.at(-1);
  }

  next() {
    const token = this.peek();
    if (token.type !== 'eof') this.index++;
    return token;
  }

  at(key) {
    return tokenKey(this.peek()) === key;
  }

  accept(key) {
    return this.at(key) ? this.next() : null;
  }

  expect(key) {
    return this.accept(key) ?? this.fail(`expected ${key}`);
  }

  fail(message) {
    throw regoError(CODES.parse, message);
  }

  mark() {
    return { index: this.index, wildcards: this.wildcards };
  }

  reset({ index, wildcards }) {
    this.index = index;
    this.wildcards = wildcards;
  }

  text(fromToken) {
    return this.source.slice(fromToken.start, this.tokens[this.index - 1]?.end ?? fromToken.start);
  }

  atName(operand = false) {
    const token = this.peek();
    if (token.type === 'ident') return true;
    if (token.type !== 'keyword') return false;
    const next = this.peek(1);
    return (operand && token.value === 'contains') ||
      (token.end === next.start && (tokenKey(next) === '.' || tokenKey(next) === '['));
  }

  name(operand = false) {
    if (!this.atName(operand)) return this.fail('expected a name');
    const { value, text } = this.next();
    return variable(value === '_' ? `_$${this.wildcards++}` : value, text);
  }

  adjacent() {
    return this.peek().start === this.tokens[this.index - 1]?.end;
  }

  parseRef(head, spaced = false) {
    const start = this.tokens[this.index - 1];
    const path = [];
    if (head.kind === 'Scalar' && this.at('(') && this.adjacent()) return this.fail('invalid call target');
    while (this.adjacent() || (spaced && path.length === 0)) {
      if (this.accept('.')) {
        const token = this.next();
        if (token.start !== this.tokens[this.index - 2]?.end ||
            (token.type !== 'ident' && token.type !== 'keyword')) return this.fail('expected a field name');
        path.push(scalar(token.value, token.text));
      } else if (this.accept('[')) {
        path.push(this.termWithMembership());
        this.expect(']');
      } else {
        break;
      }
    }
    if (path.length === 0) return head;
    if (head.kind === 'Scalar') return this.fail('invalid reference head');
    const ref = head.kind === 'Ref' ? head : asRef(head);
    return { ...ref, text: head.text + this.source.slice(start.end, this.tokens[this.index - 1].end),
      path: [...ref.path, ...path] };
  }

  parseArgs() {
    this.expect('(');
    const args = [];
    if (this.accept(')')) return args;
    do {
      args.push(this.parseTerm());
      if (!this.accept(',')) break;
    } while (!this.at(')'));
    this.expect(')');
    return args;
  }

  parseNameTerm(start) {
    const head = this.name(true);
    let term = this.parseRef(head);
    if (this.at('(') && this.adjacent()) {
      const args = this.parseArgs();
      term = this.parseRef(call(asRef(term), args, this.text(start)));
    } else if (ROOT_DOCUMENTS.includes(head.name)) {
      term = asRef(term);
    }
    return term;
  }

  parseOperand() {
    const token = this.peek();
    if (token.type === 'ident' && token.value === 'set' && token.end === this.peek(1).start &&
        tokenKey(this.peek(1)) === '(' && tokenKey(this.peek(2)) === ')') {
      const parse = syntaxOf('term', 'set()');
      if (parse !== undefined) return this.parseRef(parse(this, token));
    }
    if (this.atName(true)) return this.parseNameTerm(token);
    if (token.type === 'number' || token.type === 'string' || (token.type === 'keyword' && SCALARS.has(token.value))) {
      this.next();
      const value = SCALARS.has(tokenKey(token)) ? SCALARS.get(token.value) : token.value;
      return this.parseRef(scalar(value, token.text));
    }
    if (this.accept('-')) {
      if (this.at('number')) return this.parseRef(scalar(num(`-${this.next().value.text}`), this.text(token)));
      if (!this.atName(true)) return this.fail('expected a number or reference after minus');
      const term = this.parseTerm(TERM_POWER);
      return opCall('minus', token, [scalar(num(0), '0'), term], this.text(token));
    }
    if (this.accept('(')) {
      const term = this.termWithMembership();
      this.expect(')');
      return this.parseRef({ ...term, text: this.text(token) });
    }
    const parse = syntaxOf('term', tokenKey(token));
    if (parse !== undefined) return this.parseRef(parse(this, token));
    return this.fail(`expected a term near ${token.text || 'end of text'}`);
  }

  parseTerm(minPower = 0) {
    const start = this.peek();
    let term = this.parseOperand();
    for (;;) {
      const token = this.peek();
      const key = tokenKey(token);
      if (!Object.hasOwn(INFIX, key) || INFIX[key].power <= minPower || (key === 'in' && this.atName())) return term;
      const parse = syntaxOf('infix', key);
      if (parse !== undefined) {
        term = parse(this, term, token);
      } else {
        this.next();
        const { builtin, power } = INFIX[key];
        term = opCall(builtin, token, [term, this.parseTerm(power)], this.text(start));
      }
    }
  }

  termWithMembership() {
    const left = this.parseTerm();
    if (!this.at(',')) return left;
    const parse = syntaxOf('infix', 'in');
    return parse?.(this, left, this.peek()) ?? left;
  }

  expression(start) {
    let term = this.termWithMembership();
    const op = this.accept('=') ?? this.accept(':=');
    if (op !== null) {
      const right = this.termWithMembership();
      term = opCall(op.value === '=' ? UNIFY : ASSIGN, op, [term, right], this.text(start));
    }
    return { kind: 'Expr', text: this.text(start), term, negated: false, with: [] };
  }

  modifiers() {
    const modifiers = [];
    while (this.at('with') && !this.atName()) {
      this.next();
      const target = asRef(this.parseRef(this.name(true)));
      this.expect('as');
      modifiers.push({ target, value: this.parseTerm() });
    }
    return modifiers;
  }

  parseLiteral() {
    const start = this.peek();
    const parse = this.atName() ? undefined : syntaxOf('literal', tokenKey(start));
    const literal = parse === undefined ? this.expression(start) : parse(this, start);
    const result = { negated: false, ...literal, with: [...(literal.with ?? []), ...this.modifiers()],
      text: this.text(start) };
    const logic = this.peek();
    if (!this.logic.includes(logic.value)) return result;
    const parseLogic = syntaxOf('logic', logic.value);
    return parseLogic === undefined ? result : parseLogic(this, result, logic);
  }

  parseBody(close) {
    const body = [];
    while (!this.at(close)) {
      body.push(this.parseLiteral());
      if (this.at(close)) break;
      if (this.accept(';')) {
        if (this.at(close)) return this.fail('expected a literal after semicolon');
      } else if (close !== 'eof' && !this.peek().nl) {
        return this.fail('expected a newline or semicolon');
      }
    }
    this.expect(close);
    return body;
  }
}

export function parseModule(text, index) {
  return moduleOf(new Parser(text), index);
}

export function parseQuery(text) {
  const parser = new Parser(text);
  const body = parser.parseBody('eof');
  if (body.length === 0) return parser.fail('expected a query');
  return body;
}
