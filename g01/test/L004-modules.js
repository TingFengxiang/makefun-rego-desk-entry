import assert from 'node:assert/strict';
import { test } from 'node:test';
import { treeNodeAt } from '../src/compiler/modules.js';
import { compileProgram, STAGES } from '../src/core/compile.js';
import { num } from '../src/core/number.js';
import { stageOf } from '../src/core/registry.js';
import { parseModule, parseQuery } from '../src/parser/parser.js';

test('registers the modules stage and builds a root and empty package nodes', () => {
  const program = compileProgram([parseModule('package alpha.beta', 0)], parseQuery('data'));
  assert.deepEqual(STAGES.filter((stage) => stageOf(stage) !== undefined), ['modules']);
  assert.equal(program.tree.key, null);
  assert.equal(treeNodeAt(program.tree, []), program.tree);
  const beta = treeNodeAt(program.tree, ['alpha', 'beta']);
  assert.deepEqual(beta.path, ['alpha', 'beta']);
  assert.equal(beta.rules, null);
  assert.equal(beta.children.size, 0);
  assert.equal(treeNodeAt(program.tree, ['alpha', 'missing', 'child']), undefined);
});

test('places rule sets at their ground prefixes and separates default rules', () => {
  const rules = parseModule(`package a
default p := false
p if true
a.b[k] := input[k]
b[x].c := input[x]
c.d contains 1
f(x) := x`, 0);
  const { tree } = compileProgram([rules], []);
  const p = treeNodeAt(tree, ['a', 'p']).rules;
  assert.equal(p.default.value.value, false);
  assert.equal(p.rules.length, 1);
  assert.equal(treeNodeAt(tree, ['a', 'a', 'b']).rules.kind, 'object');
  assert.equal(treeNodeAt(tree, ['a', 'b']).rules.kind, 'ref');
  assert.equal(treeNodeAt(tree, ['a', 'c', 'd']).rules.kind, 'set');
  assert.equal(treeNodeAt(tree, ['a', 'f']).rules.kind, 'function');
});

test('keeps numeric rule-tree segment spellings and definition order by filename', () => {
  const modules = [2, 10, 0].map((index) => parseModule(`package a\np[1] = ${index}\np[1.0] = false`, index));
  const { tree } = compileProgram(modules, []);
  assert.deepEqual(treeNodeAt(tree, ['a', 'p', num('1')]).rules.rules.map(({ module }) => module), [0, 10, 2]);
  assert.equal(treeNodeAt(tree, ['a', 'p', num('1.0')]).rules.rules[0].value.value, false);
  assert.equal(treeNodeAt(tree, ['a', 'p', num('1e0')]), undefined);
  assert.equal(treeNodeAt(tree, ['a', 'p', '1']), undefined);
});

test('qualifies package rules across files and leaves function argument names local', () => {
  const a = parseModule('package a.b\np := q.r\nf(q) := q.r\nother if { q := input; q.r }', 0);
  const b = parseModule('package a.b\nq.r := 1', 1);
  compileProgram([a, b], []);
  assert.deepEqual(a.rules[0].value.path.map(({ value }) => value), ['a', 'b', 'q', 'r']);
  assert.equal(a.rules[0].value.head.name, 'data');
  assert.equal(a.rules[1].value.head.name, 'q');
  assert.equal(a.rules[2].body[1].term.head.name, 'q');
});

test('resolves builtin and function calls through the catalogue and rule tree', () => {
  const mod = parseModule('package a\nf(x) := x\np := f(count(input))', 0);
  const { query } = compileProgram([mod], parseQuery('data.a.f(1); object.get(input, "x", 0); 1 + 2; missing(1)'));
  assert.deepEqual(mod.rules[1].value.target, { kind: 'function', path: ['a', 'f'] });
  assert.deepEqual(mod.rules[1].value.args[0].target, { kind: 'builtin', name: 'count' });
  assert.deepEqual(query.map(({ term }) => term.target), [
    { kind: 'function', path: ['a', 'f'] }, { kind: 'builtin', name: 'object.get' },
    { kind: 'builtin', name: 'plus' }, null,
  ]);
});

test('reports reserved root names with OPA compile messages', () => {
  for (const [source, message] of [
    ['data.p := 1', 'rules must not shadow data (use a different rule name)'],
    ['f(input) := 2', 'args must not shadow input (use a different variable name)'],
    ['p if { input := 2 }', 'variables must not shadow input (use a different variable name)'],
  ]) {
    assert.throws(() => compileProgram([parseModule(`package a\n${source}`, 0)], []),
      { code: 'rego_compile_error', message });
  }
  assert.doesNotThrow(() => compileProgram([parseModule('package input\np.input := 1', 0)], parseQuery('input := 1')));
});

test('resolves else values independently from the main rule', () => {
  const mod = parseModule('package a\nx := 1\np := x if false else := x', 0);
  compileProgram([mod], []);
  assert.deepEqual(mod.rules[1].else.value.path.map(({ value }) => value), ['a', 'x']);
});
