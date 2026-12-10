import assert from 'node:assert/strict';
import { test } from 'node:test';
import { queryRows } from '../src/api/query.js';
import { compileProgram } from '../src/core/compile.js';
import { Context, Env } from '../src/core/env.js';
import { CODES, regoError } from '../src/core/errors.js';
import { evalBody, evaluate, first, match } from '../src/core/eval.js';
import { parseJSON } from '../src/core/json.js';
import { num } from '../src/core/number.js';
import { defineBuiltin, defineHook, defineRule, defineSpecial } from '../src/core/registry.js';
import { arrayOf, objectOf, setOf } from '../src/core/value.js';
import { dataAt, evalArgs } from '../src/eval/eval.js';
import { parseModule, parseQuery } from '../src/parser/parser.js';

const divideByZero = regoError(CODES.evalBuiltin, 'div: divide by zero');
const badOperand = regoError(CODES.evalType, 'div: operand 2 must be number but got string');
const conflict = regoError(CODES.evalConflict, 'object keys must be unique');

defineBuiltin('count', { fn: ([v]) => num(v.length) });
defineBuiltin('div', {
  fn: ([, divisor]) => {
    if (typeof divisor === 'string') throw badOperand;
    throw divideByZero;
  },
});
defineBuiltin('walk', {
  *relation([v]) {
    for (const item of v) {
      if (item === 'error') throw divideByZero;
      if (item === 'conflict') throw conflict;
      yield item;
    }
  },
});
defineSpecial('assign', function* (call, env) {
  for (const [value, branch] of evaluate(call.args[1], env)) yield* match(call.args[0], value, branch);
});
defineRule('complete', { value: () => arrayOf([num('6.00'), false]) });
defineRule('object', {
  value: () => { throw conflict; },
  lookup: (_rules, key) => (key === 'answer' ? num(42) : undefined),
});
defineRule('function', { *call(_rules, [arg]) { yield arg; } });
defineHook('extent', (node) => objectOf([...node.children.values()].map(({ key }) => [key, true])));
defineHook('merge', (base, node) =>
  objectOf([...base, ...[...node.children.values()].map(({ key }) => [key, true])]));

function context(query, options = {}) {
  const { data = '{}', input, modules = [], strict } = options;
  return new Context({
    program: compileProgram(modules.map(parseModule), parseQuery(query)),
    data: parseJSON(data),
    input: input === undefined ? undefined : parseJSON(input),
    strict,
  });
}

function values(query, options) {
  const ctx = context(query, options);
  return [...evaluate(ctx.program.query[0].term, Env.of(ctx))].map(([value]) => value);
}

test('reads and matches variables immutably by exact equality', () => {
  const env = Env.of(context('x'));
  const variable = env.ctx.program.query[0].term;
  assert.equal(first(variable, env), undefined);
  const [bound] = [...match(variable, num('1.0'), env)];
  assert.equal(env.lookup('x'), undefined);
  assert.equal(first(variable, bound)[0].text, '1.0');
  assert.deepEqual([...match(variable, num('1e0'), bound)], [bound]);
  assert.deepEqual([...match(variable, num(2), bound)], []);
});

test('uses distinct array and object lookup semantics for base data and input', () => {
  const input = '{"arr":[7,8],"1":4,"1.0":5,"true":6,"null":7}';
  const documents = { input, data: input };
  for (const [query, value] of [
    ['data.arr["01"]', '8'], ['data.arr["+1"]', '8'], ['input.arr[1.0]', '8'], ['input.arr[-0]', '7'],
    ['data[1.0]', '5'], ['data[1]', '4'],
  ]) {
    assert.deepEqual(values(query, documents).map((n) => n.text), [value], query);
  }
  for (const query of [
    'input.arr["01"]', 'input.arr[1e0]', 'data.arr[1.0]', 'data.arr[1e0]', 'input[1]', 'data[true]', 'data[null]',
    'data.arr[99]', 'input.arr[-1]',
  ]) {
    assert.deepEqual(values(query, documents), [], query);
  }
});

test('iterates input objects in code point order and reuses a bound index', () => {
  const ctx = context('input[i][i]', { input: '{"b":{"b":8},"a":{"a":1},"c":{}}' });
  const [literal] = ctx.program.query;
  const env = Env.of(ctx);
  const pairs = [...evaluate(literal.term, env)];
  assert.deepEqual(pairs.map(([value, branch]) => [value.text, branch.lookup('i')]), [['1', 'a'], ['8', 'b']]);
  assert.equal(env.lookup('i'), undefined);
});

test('walks values rooted at variables, including set member lookup by value', () => {
  const ctx = context('s[1]; s[i]');
  const env = Env.of(ctx).bind('s', setOf([num('1.0'), 'z', null]));
  assert.equal(first(ctx.program.query[0].term, env)[0].text, '1');
  assert.deepEqual([...evaluate(ctx.program.query[1].term, env)].map(([value]) => value),
    [null, num('1.0'), 'z']);
});

test('evaluates arguments in left-to-right lazy branches', () => {
  const ctx = context('count(input[i], input[i])', { input: '[[1], [2, 3]]' });
  const { args } = ctx.program.query[0].term;
  const tuples = [...evalArgs(args, Env.of(ctx))];
  assert.deepEqual(tuples.map(([pair, branch]) => [pair[0].length, pair[1].length, branch.lookup('i').text]),
    [[1, 1, '0'], [2, 2, '1']]);
  assert.deepEqual([...evalArgs([], Env.of(ctx))].map(([tuple]) => tuple), [[]]);
});

test('dispatches value builtins, relation builtins and special calls', () => {
  const ctx = context('count(input, output); x := output', { input: '[1, 2]' });
  const [env] = [...evalBody(ctx.program.query, Env.of(ctx))];
  assert.equal(env.lookup('output').text, '2');
  assert.equal(env.lookup('x').text, '2');
  assert.equal(values('count(input)', { input: '[1, 2]' })[0].text, '2');
  assert.deepEqual(values('count(input, 3)', { input: '[1, 2]' }), []);
  assert.deepEqual(values('walk(input)', { input: '[true,false,null]' }), [true, false, null]);
});

test('keeps errors lazy and collects the first builtin error across branches', () => {
  const lazy = context('walk(input)', { input: '[true,"error"]' });
  assert.equal(first(lazy.program.query[0].term, Env.of(lazy))[0], true);
  assert.deepEqual(lazy.builtinErrors, []);
  assert.equal([...queryRows(lazy)].length, 1);
  assert.deepEqual(lazy.builtinErrors, [divideByZero]);

  const ctx = context('div(1,input[i])', { input: '[0,"bad"]', strict: true });
  assert.throws(() => [...queryRows(ctx)], (err) => err === divideByZero);
  assert.deepEqual(ctx.builtinErrors, [divideByZero, badOperand]);
});

test('surfaces a conflict immediately even after a prior builtin error', () => {
  const ctx = context('walk(input[i])', { input: '[["error"],["conflict"]]', strict: true });
  assert.throws(() => [...queryRows(ctx)], (err) => err === conflict);
  assert.deepEqual(ctx.builtinErrors, [divideByZero]);
});

test('checks a call output against false independently from expression truthiness', () => {
  const ctx = context('walk(input, false)', { input: '[false]' });
  assert.equal([...evalBody(ctx.program.query, Env.of(ctx))].length, 1);
  const noOutput = context('walk(input)', { input: '[false]' });
  assert.equal([...evalBody(noOutput.program.query, Env.of(noOutput))].length, 0);
  assert.equal([...queryRows(noOutput)].length, 0);
});

test('walks complete rules and calls function registry entries', () => {
  const modules = ['package a\np := 1\nf(x) := x'];
  assert.equal(values('data.a.p[0.0]', { modules })[0].text, '6.00');
  assert.deepEqual(values('data.a.p["0"]', { modules }), []);
  assert.equal(values('data.a.f(4, 4.0)', { modules })[0], true);
  assert.equal(values('data.a.f(4)', { modules })[0].text, '4');
});

test('uses the keyed object rule evaluator and can fall back to a child', () => {
  const modules = ['package a\np[x] := input[x]\np.child := 1'];
  const ctx = context('data.a.p.answer', { modules });
  const env = Env.of(ctx);
  assert.equal(dataAt(['a', 'p', 'answer'], env).text, '42');
  assert.deepEqual(dataAt(['a', 'p', 'child'], env), arrayOf([num('6.00'), false]));
  assert.equal(dataAt(['a', 'p', 'missing'], env), undefined);
  assert.throws(() => dataAt(['a', 'p'], env), (err) => err === conflict);
});

test('uses the extent and merge hooks when a ref reaches a package', () => {
  const modules = ['package a\np := 1'];
  const original = context('data.a', { modules });
  assert.equal(dataAt(['a'], Env.of(original)).get('p'), true);
  const ctx = context('data.a[k]', { modules, data: '{"a":{"z":false}}' });
  const pairs = [...evaluate(ctx.program.query[0].term, Env.of(ctx))];
  assert.deepEqual(pairs.map(([value, branch]) => [value, branch.lookup('k')]), [[true, 'p'], [false, 'z']]);
  assert.equal(dataAt(['a', 'z'], Env.of(ctx)), false);
});
