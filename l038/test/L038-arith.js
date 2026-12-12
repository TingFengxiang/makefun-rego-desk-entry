// Exercise the evaluator and serializer together so JSON parsing cannot round away a failure.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rego } from '../src/index.js';
import { num, RegoNumber } from '../src/core/number.js';
import { add, divide, multiply, subtract } from '../src/builtins/arith.js';

function expectBinding(query, text, input) {
  const expected = `[{"bindings":{"x":${text}},"expressions":[{"text":${JSON.stringify(query)},"value":true}]}]`;
  assert.equal(rego({ query, input, strict: true }), expected);
}

function expressions(cases) {
  for (const [expression, text] of cases) expectBinding(`x := ${expression}`, text);
}

function expectError(query, code, message, input) {
  assert.throws(() => rego({ query, input, strict: true }), { name: 'RegoError', code, message });
}

test('plus preserves decimal and integer precision and prints canonical digits', () => {
  expressions([
    ['0.1 + 0.2', '0.3'],
    ['49649733057 + 1', '49649733058'],
    ['1e30 + 1', '1000000000000000000000000000001'],
    ['10.00 + 5', '15'],
    ['-0.0 + 0e20', '0'],
  ]);
});

test('numeric minus preserves the low digits across borrowing and cancellation', () => {
  expressions([
    ['1e30 - 0.01', '999999999999999999999999999999.99'],
    ['2.5 - 2.5', '0'],
    ['1e-30 - 3e-30', '-0.' + '0'.repeat(29) + '2'],
  ]);
});

test('multiplication handles signs, trailing zeros, and large coefficients', () => {
  expressions([
    ['1.50 * 2', '3'],
    ['-125e-2 * -8e-1', '1'],
    ['-0 * 4', '0'],
    ['99999999999999999999 * 99999999999999999999', '9999999999999999999800000000000000000001'],
  ]);
});

test('exact arithmetic uses exponent notation beyond 100,000 padding zeros', () => {
  expressions([
    ['9e100000 + 1e100000', '1e100001'],
    ['0 - 12e-100003', '-12e-100003'],
    ['-5e100000000 * 2', '-1e100000001'],
    ['5e-100000 * 2e-3', '1e-100002'],
    ['0 * 1e100000000', '0'],
  ]);
  const zeros = '0'.repeat(100000);
  assert.equal(add(num('1e100000'), num(0)).text, '1' + zeros);
  assert.equal(multiply(num('1e-100001'), num(1)).text, '0.' + zeros + '1');
});

test('addition and subtraction align nonzero operands exactly across a 100,000-place gap', () => {
  const high = num('1e100000');
  assert.equal(add(num(1), high).text, '1' + '0'.repeat(99999) + '1');
  assert.equal(subtract(high, num(1)).text, '9'.repeat(100000));
});

test('addition and subtraction report unbounded alignment as a builtin error', () => {
  expectError('1e100000000 + 1', 'eval_builtin_error', 'plus: exponent gap exceeds 100000');
  expectError('1e-100001 - 1', 'eval_builtin_error', 'minus: exponent gap exceeds 100000');
  assert.equal(rego({ query: '1 - 1e100000000' }), '[]');
});

test('division prints terminating quotients exactly after reduction', () => {
  expressions([
    ['1 / 8', '0.125'],
    ['10 / 4', '2.5'],
    ['-3 / 24', '-0.125'],
    ['1 / ' + 2n ** 150n, '0.' + (5n ** 150n).toString().padStart(150, '0')],
    ['1 / ' + 5n ** 70n, '0.' + (2n ** 70n).toString().padStart(70, '0')],
    ['1e400 / 1e-400', '1' + '0'.repeat(800)],
    ['1e-400 / 1e400', '0.' + '0'.repeat(799) + '1'],
  ]);
});

test('recurring division prints the shortest rounded binary64 text', () => {
  expressions([
    ['1 / 3', '0.3333333333333333'],
    ['2 / -3', '-0.6666666666666666'],
    ['1e400 / 3e400', '0.3333333333333333'],
    ['2e-323 / 3', '5e-324'],
  ]);
});

test('out-of-range recurring quotients retain their magnitude and carry a rounded ten', () => {
  expressions([
    ['1e-400 / 3', '3.3333333333333335e-401'],
    ['1e-1000000000 / -3', '-3.3333333333333335e-1000000001'],
    ['1e1000000000 / 3', '3.3333333333333335e999999999'],
    ['29999999999999999999e400 / 3', '1e419'],
    ['-29999999999999999999e-400 / 3', '-1e-381'],
  ]);
});

test('zero divisor spellings have the same error', () => {
  for (const zero of ['0', '-0', '0.0', '0e5']) {
    expectError(`1 / ${zero}`, 'eval_builtin_error', 'div: divide by zero');
  }
});

test('remainder truncates toward zero and accepts integer-valued spellings', () => {
  expressions([
    ['-7 % 4', '-3'], ['7 % -4', '3'], ['-7 % -4', '-3'], ['-8 % 4', '0'],
    ['7.0 % 4', '3'], ['1e2 % 7', '2'], ['1e32 % 11', '1'],
  ]);
});

test('remainder works beyond the integer expansion limit', () => {
  expressions([
    ['-1e1000000000 % 7', '-4'],
    ['17 % -1e1000000000', '17'],
    ['314159e1000000000 % 15e1000000001', '59e1000000000'],
    ['-1e1000000002 % 7e1000000000', '-2e1000000000'],
  ]);
});

test('remainder checks fractional operands before checking for zero', () => {
  for (const query of ['1.1 % 1', '1 % 0.1', '1.1 % 0']) {
    expectError(query, 'eval_builtin_error', 'rem: modulo on floating-point number');
  }
  expectError('1 % -0.0', 'eval_builtin_error', 'rem: modulo by zero');
});

test('set difference compares numbers and nested elements by value', () => {
  expressions([
    ['{1,2,3} - {2.0,3}', '[1]'],
    ['{{"a":[1,{2}]}, [2.0], 7} - {[2], {"a":[1.0,{2.0}]}}', '[7]'],
    ['{1} - {1.0}', '[]'],
    ['set() - {1}', '[]'],
  ]);
});

for (const name of ['plus', 'mul', 'div', 'rem']) {
  test(`${name} reports the first invalid operand and its type`, () => {
    const query = `${name}(input.a, input.b, x)`;
    const check = (input, position, type) => expectError(query, 'eval_type_error',
      `${name}: operand ${position} must be number but got ${type}`, input);
    check('{"a":"1","b":false}', 1, 'string');
    check('{"a":1,"b":[]}', 2, 'array');
  });
}

test('minus dispatches on operand one and checks operand two against it', () => {
  for (const [query, input, detail] of [
    ['minus(input, 0, x)', 'false', '1 must be one of {number, set} but got boolean'],
    ['minus({1}, input, x)', '1', '2 must be set but got number'],
    ['minus(input, {1}, x)', '1', '2 must be number but got set'],
  ]) expectError(query, 'eval_type_error', `minus: operand ${detail}`, input);
});

test('the evaluator handles undefined calls, unary minus on a ref, and output arguments', () => {
  assert.equal(rego({ query: 'div(1, 0, x)' }), '[]');
  assert.equal(rego({ query: 'plus(input, 1, x)', input: 'null' }), '[]');
  expectBinding('x := -input.n', '-0.25', '{"n":2.50e-1}');
  expectBinding('plus(1, 2, x)', '3');
});

test('the four arithmetic exports return RegoNumbers with the same result text', () => {
  for (const [op, left, right, expected] of [
    [add, '0.0001', '0.0002', '0.0003'],
    [subtract, '1e-1000000000', '1e-1000000000', '0'],
    [multiply, '1e1000000000', '-1e-1000000000', '-1'],
    [divide, '1e1000000000', '8e-1000000000', '125e1999999997'],
  ]) {
    const result = op(num(left), num(right));
    assert.ok(result instanceof RegoNumber);
    assert.equal(result.text, expected);
  }
  assert.throws(() => divide(num('1'), num('-0')), { code: 'eval_builtin_error', message: 'div: divide by zero' });
});
