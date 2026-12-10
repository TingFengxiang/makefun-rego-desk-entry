import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defineSyntax } from '../src/core/registry.js';
import { parseModule, parseQuery } from '../src/parser/parser.js';

test('builds the package, import, comment and logic AST', () => {
  const mod = parseModule('# meta\npackage a["b-c"].if\nimport data.lib as lib\nimport rego.v2\np := 1', 4);
  assert.equal(mod.kind, 'Module');
  assert.equal(mod.package.head.name, 'data');
  assert.deepEqual(mod.package.path.map(({ value }) => value), ['a', 'b-c', 'if']);
  assert.equal(mod.imports[0].alias, 'lib');
  assert.equal(mod.imports[1].alias, null);
  assert.deepEqual(mod.comments, [{ text: ' meta', line: 1, col: 1 }]);
  assert.deepEqual(mod.logic, ['and', 'or']);
  assert.equal(mod.rules[0].module, 4);
  assert.equal(mod.rules[0].line, 5);
});

test('classifies every rule head and keeps reference segments', () => {
  const { rules } = parseModule(`package a
p.q[1] = "value"
r contains x if input[x]
s.q[k] if { true }
t[k].q := 3 if { input[k]; true }
u[x][y] contains z if input[x][y][z]
f(x, y) := x
default allow
empty if {}
as.foo := 5`, 0);
  assert.deepEqual(rules.map(({ kind }) => kind),
    ['complete', 'set', 'object', 'ref', 'ref', 'function', 'complete', 'complete', 'complete']);
  assert.deepEqual(rules[0].ref.path.map(({ value }) => value?.text ?? value), ['q', '1']);
  assert.equal(rules[0].assign, false);
  assert.equal(rules[1].key.name, 'x');
  assert.equal(rules[2].key.name, 'k');
  assert.equal(rules[2].ref.path.at(-1).name, 'k');
  assert.deepEqual(rules[3].body.map(({ text }) => text), ['input[k]', 'true']);
  assert.equal(rules[4].key.name, 'z');
  assert.deepEqual(rules[5].args.map(({ name }) => name), ['x', 'y']);
  assert.equal(rules[6].default, true);
  assert.equal(rules[6].value, null);
  assert.deepEqual(rules[7].body, []);
  assert.equal(rules[8].ref.head.name, 'as');
});

test('reads same-line rule declarations, default functions, and chained else bodies', () => {
  const { rules: [root, f, g] } = parseModule(
    'package a\np := 1 if { false } else = 2 if { false } else := 3\nf(x) default g(x) := 0', 7);
  assert.equal(root.else.value.value.text, '2');
  assert.equal(root.else.else.assign, true);
  assert.equal(root.else.else.value.value.text, '3');
  assert.equal(root.else.else.module, 7);
  assert.equal(f.value, null);
  assert.ok(g.default);
});

test('uses precedence climbing, left associativity, unary minus, and literal operators', () => {
  const [expr, assign] = parseQuery('x = (1 + 2 * 3 - 4) | a & b == -input.n; y := -20E-2');
  const [lhs, comparison] = expr.term.args;
  assert.equal(lhs.name, 'x');
  assert.equal(expr.term.fn.head.name, 'eq');
  assert.equal(comparison.infix, '==');
  const [union, negative] = comparison.args;
  assert.equal(union.infix, '|');
  assert.equal(union.args[1].infix, '&');
  assert.equal(union.args[0].args[0].args[1].infix, '*');
  assert.equal(negative.fn.head.name, 'minus');
  assert.equal(negative.args[0].value.text, '0');
  assert.equal(assign.term.infix, ':=');
  assert.equal(assign.term.args[1].value.text, '-20E-2');
});

test('keeps source spans, keyword segments, calls, wildcard identity and with modifiers', () => {
  const [literal] = parseQuery('  object.get(input.with[_], input.if[_], false) with input.x as 42 with data.y as null # skip');
  assert.equal(literal.text, 'object.get(input.with[_], input.if[_], false) with input.x as 42 with data.y as null');
  assert.equal(literal.term.fn.path[0].value, 'get');
  assert.equal(literal.term.args[0].path[1].name, '_$0');
  assert.equal(literal.term.args[1].path[1].name, '_$1');
  assert.deepEqual(literal.with.map(({ target }) => target.text), ['input.x', 'data.y']);
  assert.equal(literal.with[1].value.value, null);
  assert.equal(parseQuery('contains("a", "a")')[0].term.fn.head.name, 'contains');
});

test('continues infix across newlines and treats a separated paren as a literal', () => {
  assert.deepEqual(parseQuery('input\n - 1\n(2) true').map(({ text }) => text), ['input\n - 1', '(2)', 'true']);
  assert.deepEqual(parseQuery('input (2)').map(({ text }) => text), ['input', '(2)']);
});

test('delegates term syntax and continues parsing reference suffixes', () => {
  defineSyntax('term', '[', (p, token) => {
    p.expect('[');
    const items = [p.parseTerm()];
    p.expect(']');
    return { kind: 'ArrayTerm', text: p.text(token), items };
  });
  defineSyntax('term', 'set()', (p, token) => {
    p.expect('ident');
    p.expect('(');
    p.expect(')');
    return { kind: 'SetTerm', text: p.text(token), items: [] };
  });
  const [ref, set] = parseQuery('[3][0]\nset()');
  assert.equal(ref.term.head.kind, 'ArrayTerm');
  assert.equal(ref.term.path[0].value.text, '0');
  assert.equal(set.term.kind, 'SetTerm');
});

test('delegates literal, logic, and two-term membership and supports parser rollback', () => {
  defineSyntax('literal', 'not', (p, token) => {
    p.expect('not');
    const term = p.parseTerm();
    return { kind: 'Expr', text: p.text(token), term, negated: true, with: [] };
  });
  defineSyntax('logic', 'and', (p, left) => {
    p.expect('ident');
    return { kind: 'And', left: [left], right: [p.parseLiteral()], with: [], negated: false };
  });
  defineSyntax('infix', 'in', (p, left, token) => {
    const mark = p.mark();
    const items = [left];
    if (token.value === ',') {
      p.next();
      items.push(p.parseTerm(10));
    }
    if (!p.accept('in')) {
      p.reset(mark);
      return null;
    }
    return { kind: 'TestMembership', text: p.text(token), items, domain: p.parseTerm(10) };
  });
  const [literal] = parseQuery('k, v in input');
  assert.deepEqual(literal.term.items.map(({ name }) => name), ['k', 'v']);
  const { rules } = parseModule('package a\nimport future.keywords.and\np if { not false and true }', 0);
  assert.deepEqual(rules[0].body[0].left.map(({ negated }) => negated), [true]);
  assert.throws(() => parseQuery('x, y'), { code: 'rego_parse_error' });
});

test('rejects malformed bodies, refs, rules, imports, and incomplete queries', () => {
  for (const query of ['', 'a;', 'a[1', 'a..b', '(a := 2)', 'f(,)', 'data .b', '"x"[0]', 'a with input 1']) {
    assert.throws(() => parseQuery(query), { code: 'rego_parse_error' }, query);
  }
  for (const suffix of [
    'p { true }', 'p[x]', 'p if { true true }', 'p if { true; }', 'p if', 'p', 'p contains x else := 1',
    'default f(x, x) := true', 'default p := input.x', 'import lib.x',
  ]) {
    assert.throws(() => parseModule(`package test\n${suffix}`, 0), { code: 'rego_parse_error' }, suffix);
  }
});
