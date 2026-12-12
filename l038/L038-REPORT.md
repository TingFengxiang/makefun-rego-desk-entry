# L038-arith build report

- Leaf: L038-arith, weight 5, wave 2, layer builtins (`+ - * / %`, unary minus, exact
  arbitrary-precision numbers, set difference, result text).
- Built by: Codex, model gpt-6.2-astra, reasoning effort high, workspace-write sandbox
  (first run was read-only and wrote nothing; rerun with `-s workspace-write`).
  A follow-up Codex pass fixed recurring-division underflow and huge-exponent guards.
- Working clone: `~/workspace/goals/taskbounty/hidden_files/makefun/rego/spec-rego-l038`,
  branch `l038-arith`, campaign head `cee863033e92b2e48072373e6ecbbda04e517338`,
  branch commit `5a819b8d284233b13078f941f604bf77e45631b5`.
- Parents L015-compare + L014-collections: both landed. Public examples: 43 total;
  needs union includes unlanded wave-2 leaves (L016, L019, L020, L021, L023, L025,
  L036), so only 18 are eligible now (ex2–ex9, ex11–ex14, ex31, ex32, ex38–ex41).
- Scope: only L038-owned files: `src/builtins/arith.js` (36 lines),
  `src/builtins/arith/decimal.js` (52), `division.js` (51), `remainder.js` (34),
  `test/L038-arith.js` (179), `docs/leaves/L038-arith.md` (28).

## Design decisions

- Retires plus/minus/mul/div/rem from L005's `SIMPLE_BUILTINS` stopgap (landed L015
  pattern); otherwise set difference stays undefined and type errors are swallowed.
- Exact decimal arithmetic on BigInt coefficients; canonical plain-decimal result
  text; exponent notation only beyond 100,000 padding zeros (value unchanged).
- Division exact when terminating (reduced denominator only 2/5 factors); recurring
  quotients round once to binary64 shortest text, magnitude kept outside binary64
  range. Remainder integrality by value (`7.0`, `1e2` accepted), Go Rem sign rules.
- Addition/subtraction exponent gap over 100,000 raises `eval_builtin_error`
  (`plus/minus: exponent gap exceeds 100000`) instead of allocating; exact through
  a 100,000-place gap. This is a guard choice, not OPA wording — revisit if a hidden
  case ever exercises it.

## Verification (Codex, then independently re-run by the parent agent, twice)

| Check | Run 1 | Run 2 |
|---|---:|---:|
| Leaf tests (`node --test test/L038-arith.js`) | 21/21 | 21/21 |
| Full suite (`node --test test/*.js`, baseline 27/27) | 48/48 | 48/48 |
| Eligible public examples (`tools/run.mjs`, 18 cases) | 18/18 | 18/18 |

- Public-example result files byte-identical across runs; bindings/errors match
  `expect` (11 results, 7 expected errors).
- Static self-check: files ≤300 lines, relative imports only, no banned
  globals/members, `node --check` clean, `git diff --check` clean. Packaged
  ESLint/dependency-cruiser/jscpd gate not run (deps not installed).

## Entry repo / submission state

- Copied into `entry/l038/` (src/test/docs + README + this report), verified
  byte-identical with the clone via `cmp`.
- NOT submitted. Wave-2 hidden cases are not confirmed posted; submitting early is
  rejected `not_reproduced` and shrinks the check allowance. Ready to submit the
  moment the wave-2 posting signal appears (first wave-2 leaf landing), after
  rebasing onto the then-current head if it has moved.
