import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';

function query(rules, ref = 'p', options = {}) {
  const modules = [rules, ...(options.moreRules ?? [])].map((source) => `package heads\n${source}`);
  return JSON.parse(rego({ modules, query: `data.heads.${ref}`, input: options.input }));
}

function value(rules, ref, options) {
  const rows = query(rules, ref, options);
  assert.equal(rows.length, 1);
  return rows[0].expressions[0].value;
}

test('a variable in the first bracket after the rule name', () => {
  assert.deepEqual(value('p[x].q.r := x if x := "first"'), { first: { q: { r: 'first' } } });
});

test('a variable between ground segments', () => {
  assert.deepEqual(value('p.q[x].r := x if x := "middle"'), { q: { middle: { r: 'middle' } } });
});

test('a variable at the end of a general ref head', () => {
  const rules = 'p[x].q[y] := v if { x := "a"; y := "b"; v := false }';
  assert.deepEqual(value(rules), { a: { q: { b: false } } });
  assert.equal(value(rules, 'p.a.q.b'), false);
});

test('a trailing variable after an entirely ground prefix', () => {
  assert.deepEqual(value('p.q[x] := x if x := "last"'), { q: { last: 'last' } });
});

test('several head variables and a repeated key share body bindings', () => {
  const rules = 'p[x][y][x][z] if { x := "a"; y := 2; z := null }';
  assert.deepEqual(value(rules), { a: { 2: { a: { null: true } } } });
  assert.equal(value(rules, 'p.a[2].a[null]'), true);
});

test('nested references can compute a key from input or another rule', () => {
  const rules = 'choice := "id"\np[choice].q[input.lookup[input.which]] = 42';
  const input = '{"lookup":{"key":"leaf"},"which":"key"}';
  assert.deepEqual(value(rules, 'p.id', { input }), { q: { leaf: 42 } });
});

test('a reference inside the head binds an index used elsewhere in the head', () => {
  const input = '{"names":["a","b"]}';
  const rules = 'p[i][input.names[i]].r := i';
  assert.deepEqual(value(rules, 'p', { input }), { 0: { a: { r: 0 } }, 1: { b: { r: 1 } } });
});

test('distinct body solutions contribute keys and can be queried with a variable', () => {
  const rules = 'p.group[name].score := score if score := input.scores[name]';
  const rows = query(rules, 'p.group[name].score', { input: '{"scores":{"b":2,"a":1}}' });
  assert.deepEqual(rows.map((row) => [row.bindings.name, row.expressions[0].value]), [['a', 1], ['b', 2]]);
});

test('ground-path contains rules collect distinct members', () => {
  const rules = 'p.q contains x if x := input.values[_]\np.q contains 2\np.q contains 9 if false';
  assert.deepEqual(value(rules, 'p.q', { input: '{"values":[2,1,2]}' }), [1, 2]);
});

test('contains at a final dynamic segment builds a set for each key', () => {
  const rules = 'p.groups[k] contains v if v := input.groups[k][_]';
  const input = '{"groups":{"a":[false,false,null],"b":[3]}}';
  assert.deepEqual(value(rules, 'p', { input }), { groups: { a: [null, false], b: [3] } });
});

test('dynamic and static contains definitions union at the same output path', () => {
  const rules = 'p[x].members contains v if v := input.values[x][_]';
  const options = {
    input: '{"values":{"a":["one","two"],"b":["two"]}}',
    moreRules: ['p.a.members contains "three"\np.a.members contains "two"'],
  };
  assert.deepEqual(value(rules, 'p', options), { a: { members: ['one', 'three', 'two'] }, b: { members: ['two'] } });
  assert.equal(value(rules, 'p.a.members.three', options), 'three');
});

test('ground rule branches and a partial-object head coexist with general heads', () => {
  const rules = 'p[x].q.r := 1 if x := "dynamic"\np[y] := 2 if y := "short"\np.fixed.q := 3';
  assert.deepEqual(value(rules), { dynamic: { q: { r: 1 } }, fixed: { q: 3 }, short: 2 });
});

test('equal overlapping paths agree across modules', () => {
  const rules = 'p[x].q := 1 if x := "a"';
  assert.deepEqual(value(rules, 'p', { moreRules: ['p.a.q := 1\np.b.q := 2'] }), { a: { q: 1 }, b: { q: 2 } });
});

test('a rule with an undefined key or a false body contributes no leaf', () => {
  const rules = 'p[input.missing].q := 1\np[x].q := 2 if { x := "a"; false }';
  assert.deepEqual(value(rules, 'p', { input: '{}' }), {});
  assert.deepEqual(query(rules, 'p.a.q', { input: '{}' }), []);
});

test('an exact first key does not read a conflicting sibling', () => {
  const rules = 'p[x].q := 1 if x := "bad"\np.bad.q := 2\np.good.q := 3';
  assert.equal(value(rules, 'p.good.q'), 3);
  assert.throws(() => query(rules), { name: 'RegoError', code: 'eval_conflict_error', message: 'object keys must be unique' });
});

test('different values for a path reported by a single head conflict', () => {
  const rules = 'p[x].q := i if x := input.names[i]';
  assert.throws(() => query(rules, 'p', { input: '{"names":["a","a"]}' }), {
    name: 'RegoError', code: 'eval_conflict_error', message: 'object keys must be unique',
  });
});

test('a rule cannot extend an object explicitly assigned by a different head', () => {
  const rules = 'p[x].q := {"r":1} if x := "a"\np.a.q.s := 2';
  assert.throws(() => query(rules), { name: 'RegoError', code: 'eval_conflict_error', message: 'object keys must be unique' });
});

for (const [name, rule] of [
  ['an empty index', 'p[].q := 1'],
  ['a missing field name', 'p[x]. := 1'],
  ['a missing set element', 'p[x].q contains'],
  ['an else on a dynamic head', 'p[x].q := 1 if x := "a" else := 2'],
]) {
  test(`the parser rejects ${name}`, () => {
    assert.throws(() => query(rule), { name: 'RegoError', code: 'rego_parse_error' });
  });
}

test('a variable with no binding in the body or head is unsafe', () => {
  assert.throws(() => query('p.q[x].r := 1'), {
    name: 'RegoError', code: 'rego_unsafe_var_error', message: 'var x is unsafe',
  });
});
