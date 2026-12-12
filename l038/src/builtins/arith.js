import { operandTypeError } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { isNumber, isSet, setOf } from '../core/value.js';
import { SIMPLE_BUILTINS } from '../eval/eval/builtins.js';
import { add, multiply, subtract } from './arith/decimal.js';
import { divide } from './arith/division.js';
import { remainder } from './arith/remainder.js';

export { add, subtract, multiply, divide };

function register(name, fn) {
  SIMPLE_BUILTINS.delete(name);
  defineBuiltin(name, { fn });
}

function registerNumeric(name, operation) {
  register(name, ([a, b]) => {
    if (!isNumber(a)) throw operandTypeError(name, 1, a, 'number');
    if (!isNumber(b)) throw operandTypeError(name, 2, b, 'number');
    return operation(a, b);
  });
}

registerNumeric('plus', add);
registerNumeric('mul', multiply);
registerNumeric('div', divide);
registerNumeric('rem', remainder);
register('minus', ([a, b]) => {
  if (isSet(a)) {
    if (!isSet(b)) throw operandTypeError('minus', 2, b, 'set');
    return setOf(a.values().filter((value) => !b.has(value)));
  }
  if (!isNumber(a)) throw operandTypeError('minus', 1, a, 'number', 'set');
  if (!isNumber(b)) throw operandTypeError('minus', 2, b, 'number');
  return subtract(a, b);
});
