# L038-arith — exact arithmetic and set difference (make.fun desk, campaign `spec-rego`)

Built by Codex (gpt-6.2-astra, reasoning effort high) in a fresh clone of the official
campaign repo https://github.com/makedotfun/spec-rego (head
`cee863033e92b2e48072373e6ecbbda04e517338`, branch `l038-arith`, commit
`5a819b8d284233b13078f941f604bf77e45631b5`). Pure JavaScript, ES modules, no
dependencies, no I/O. Design contract: `DESIGN.md` in the campaign repo, OPA v1.23.0.

L038-arith is weight 5, wave 2, layer builtins. Parents L015-compare and
L014-collections have both landed. It implements `plus`, `minus`, `mul`, `div`, `rem`
(infix `+ - * / %` and unary minus) and exports `add`/`subtract`/`multiply`/`divide`
for later leaves. It retires the five names from L005's `SIMPLE_BUILTINS` stopgap
(the landed L015 pattern) so the builtin-table path calls this leaf.

- Addition, subtraction, multiplication: exact arbitrary-precision decimal arithmetic
  (BigInt coefficients), canonical plain-decimal result text (`0.1 + 0.2 = 0.3`,
  `1e30 + 1` prints all 31 digits, zero prints `0`).
- Division: exact when the quotient terminates; recurring quotients round once to
  binary64 shortest text (`1/3 = 0.3333333333333333`), keeping magnitude outside
  binary64 range (`1e-400 / 3 = 3.3333333333333335e-401`). Zero divisor:
  `div: divide by zero`.
- Remainder: integer-valued operands by value (`7.0 % 4 = 3`, `1e2 % 7 = 2`), Go
  `big.Int.Rem` sign rules; `rem: modulo on floating-point number` /
  `rem: modulo by zero`.
- `minus` on sets is set difference by value equality.
- Operand type errors are `eval_type_error` in OPA's exact wording.

Verification: leaf tests 21/21, full suite 48/48 (baseline 27/27, no regressions),
18 eligible public examples (of 43; the rest need unlanded wave-2 leaves) 18/18 via
`tools/run.mjs`, twice, byte-identical. Not submitted — wave-2 hidden cases are not
confirmed posted; submit on the wave-2 posting signal.
