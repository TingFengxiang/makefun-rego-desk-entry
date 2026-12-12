import { decimalOf, isInteger, num, toBigInt } from '../../core/number.js';
import { builtinError } from '../../core/operands.js';
import { decimal, parts } from './decimal.js';

function powerOfTenMod(power, modulus) {
  let base = 10n % modulus;
  let result = 1n;
  while (power > 0n) {
    if (power % 2n === 1n) result = result * base % modulus;
    base = base * base % modulus;
    power /= 2n;
  }
  return result;
}

export function remainder(a, b) {
  if (!isInteger(a) || !isInteger(b)) throw builtinError('rem', 'modulo on floating-point number');
  const y = parts(b);
  if (y.coefficient === 0n) throw builtinError('rem', 'modulo by zero');
  const dividend = toBigInt(a);
  const divisor = toBigInt(b);
  if (dividend !== null && divisor !== null) return num(dividend % divisor);

  const x = parts(a);
  const gap = x.power - y.power;
  if (gap >= 0n) {
    const modulus = y.coefficient < 0n ? -y.coefficient : y.coefficient;
    const residue = (x.coefficient % modulus) * powerOfTenMod(gap, modulus) % modulus;
    return decimal(residue, y.power);
  }
  // Once the divisor has more digits than the dividend, the remainder is the dividend.
  if (-gap >= BigInt(decimalOf(a).digits.length)) return decimal(x.coefficient, x.power);
  return decimal(x.coefficient % (y.coefficient * 10n ** -gap), x.power);
}
