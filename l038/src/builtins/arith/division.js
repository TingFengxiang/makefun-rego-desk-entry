import { num, toFloat } from '../../core/number.js';
import { builtinError } from '../../core/operands.js';
import { decimal, parts } from './decimal.js';

function gcd(a, b) {
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

// Every binary64 rounding midpoint has fewer than 800 significant decimal digits
// (at most 54 bits times 5^1075). One more nonzero digit for the recurring tail
// preserves which side of every midpoint the exact quotient lies on.
function recurring(numerator, denominator, power, sign) {
  const shift = BigInt(800 + denominator.toString().length - numerator.toString().length);
  const prefix = shift >= 0n ? numerator * 10n ** shift / denominator
    : numerator / (denominator * 10n ** -shift);
  const digits = prefix.toString();
  const exponent = power - shift + BigInt(digits.length - 1);
  const mantissa = `${digits[0]}.${digits.slice(1)}1`;
  const rounded = toFloat(num(`${sign}${mantissa}e${exponent}`));
  if (rounded !== 0 && Number.isFinite(rounded)) return num(rounded);
  // Outside binary64 range, round the significand separately and carry into the exponent.
  const significand = Number(mantissa);
  if (significand === 10) return num(`${sign}1e${exponent + 1n}`);
  return num(`${sign}${significand}e${exponent}`);
}

export function divide(a, b) {
  const x = parts(a);
  const y = parts(b);
  if (y.coefficient === 0n) throw builtinError('div', 'divide by zero');
  if (x.coefficient === 0n) return num(0);
  const negative = (x.coefficient < 0n) !== (y.coefficient < 0n);
  const absX = x.coefficient < 0n ? -x.coefficient : x.coefficient;
  const absY = y.coefficient < 0n ? -y.coefficient : y.coefficient;
  const factor = gcd(absX, absY);
  const numerator = absX / factor;
  const denominator = absY / factor;
  const power = x.power - y.power;
  const signed = negative ? -numerator : numerator;
  if (denominator === 1n) return decimal(signed, power);

  // A reduced denominator divides 10^k iff its only prime factors are 2 and 5.
  // Its bit length bounds both multiplicities, independently of the input exponents.
  if (denominator % 2n === 0n || denominator % 5n === 0n) {
    const places = BigInt(denominator.toString(2).length);
    const unit = 10n ** places;
    if (unit % denominator === 0n) return decimal(signed * (unit / denominator), power - places);
  }
  return recurring(numerator, denominator, power, negative ? '-' : '');
}
