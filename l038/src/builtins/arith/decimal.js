// A signed coefficient times ten to the given power. Keep the power separate so
// operations on values such as 1e1000000000 can cancel their exponents first.
import { decimalOf, MAX_INTEGER_DIGITS, num } from '../../core/number.js';
import { builtinError } from '../../core/operands.js';

const digitLimit = BigInt(MAX_INTEGER_DIGITS);

export function parts(value) {
  const { sign, digits, exp } = decimalOf(value);
  return { coefficient: BigInt(sign) * BigInt(digits), power: exp - BigInt(digits.length) };
}

export function decimal(coefficient, power) {
  if (coefficient === 0n) return num(0);
  const sign = coefficient < 0n ? '-' : '';
  const raw = (coefficient < 0n ? -coefficient : coefficient).toString();
  let end = raw.length;
  while (raw[end - 1] === '0') end--;
  const digits = raw.slice(0, end);
  const point = BigInt(raw.length) + power;
  const places = point - BigInt(end);

  // Avoid creating an enormous string solely for its leading or trailing zeros.
  if (places > digitLimit || point < -digitLimit) return num(`${sign}${digits}e${places}`);
  if (places >= 0n) return num(sign + digits + '0'.repeat(Number(places)));
  if (point <= 0n) return num(`${sign}0.${'0'.repeat(Number(-point))}${digits}`);
  return num(`${sign}${digits.slice(0, Number(point))}.${digits.slice(Number(point))}`);
}

function sum(a, b, name) {
  const x = parts(a);
  const y = parts(b);
  const right = name === 'minus' ? -y.coefficient : y.coefficient;
  if (x.coefficient === 0n) return decimal(right, y.power);
  if (right === 0n) return decimal(x.coefficient, x.power);
  const common = x.power < y.power ? x.power : y.power;
  const leftShift = x.power - common;
  const rightShift = y.power - common;
  if (leftShift > digitLimit || rightShift > digitLimit) {
    throw builtinError(name, `exponent gap exceeds ${digitLimit}`);
  }
  return decimal(x.coefficient * 10n ** leftShift + right * 10n ** rightShift, common);
}

export const add = (a, b) => sum(a, b, 'plus');
export const subtract = (a, b) => sum(a, b, 'minus');

export function multiply(a, b) {
  const x = parts(a);
  const y = parts(b);
  return decimal(x.coefficient * y.coefficient, x.power + y.power);
}
