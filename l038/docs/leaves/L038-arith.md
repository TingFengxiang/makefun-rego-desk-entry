# L038 arithmetic

The evaluator calls `plus`, `minus`, `mul`, `div`, and `rem` through the builtin registry for both infix expressions and calls with an output argument. The numeric helpers `add(a, b)`, `subtract(a, b)`, `multiply(a, b)`, and `divide(a, b)` take and return RegoNumbers.

Addition, subtraction, and multiplication operate on signed BigInt coefficients and decimal exponents. Addition and subtraction align two nonzero coefficients only when their powers of ten differ by at most 100,000. Unary minus on a reference evaluates as subtraction from zero and needs no alignment.

Exact arithmetic results use plain decimal digits, omit trailing fractional zeros, and print every zero as `0`. For example, `0.1 + 0.2` prints `0.3` and `1.50 * 2` prints `3`. When a plain decimal would need more than 100,000 leading fractional zeros or trailing integer zeros, the result uses exact exponent notation.

Division reduces the fraction first. A denominator whose only prime factors are 2 and 5 gives an exact decimal, however many significant digits it takes. A recurring quotient rounds once to binary64 and prints its shortest round-trip text, so `2 / 3` prints `0.6666666666666666`. If rounding gives infinity or zero, division rounds the significand to binary64 and preserves the decimal scale. For example, `1e-400 / 3` prints `3.3333333333333335e-401`. A significand that rounds to 10 becomes 1 with the exponent increased by one.

Remainder tests integrality by value, so `7.0 % 4` gives `3` and `1e2 % 7` gives `2`. Integer division truncates toward zero, giving a nonzero remainder the sign of the dividend. Beyond the core's 100,000-digit integer conversion limit, the calculation factors out a common power of ten and uses modular exponentiation when scaling the dividend.

For sets, `minus` builds a new set from left-hand elements absent from the right-hand set. Membership uses Rego value equality, including nested collections and equivalent number spellings.

## Errors

The builtin throws the first applicable error. In strict mode it reaches the caller. In ordinary evaluation the call is undefined.

| Condition | Code | Message |
| --- | --- | --- |
| Wrong operand type for `plus`, `mul`, `div`, or `rem` | `eval_type_error` | `<name>: operand <position> must be number but got <type>` |
| Invalid first operand for `minus` | `eval_type_error` | `minus: operand 1 must be one of {number, set} but got <type>` |
| Numeric first operand for `minus`, wrong second operand | `eval_type_error` | `minus: operand 2 must be number but got <type>` |
| Set first operand for `minus`, wrong second operand | `eval_type_error` | `minus: operand 2 must be set but got <type>` |
| Aligning two nonzero operands for `plus` or `minus` needs a shift over 100,000 places | `eval_builtin_error` | `<name>: exponent gap exceeds 100000` |
| Zero divisor for `div` | `eval_builtin_error` | `div: divide by zero` |
| Either operand for `rem` has a fractional part, including when the divisor is zero | `eval_builtin_error` | `rem: modulo on floating-point number` |
| Both operands for `rem` are integers and the divisor is zero | `eval_builtin_error` | `rem: modulo by zero` |
