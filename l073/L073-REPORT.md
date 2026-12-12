# L073-re2 build report

- Leaf: L073-re2, weight 8, wave 4, layer builtins. Parents: L005-eval (landed with G01).
- Model: Codex gpt-6.2-astra, reasoning effort high (astra verified accessible; chosen for the
  hardest leaf per the user's instruction to pick by complexity).
- Campaign head: `074b8efa0769ca959c310eb941453a41afea9181` at build time, branch `l073-re2`, in a fresh clone
  at `~/workspace/goals/taskbounty/hidden_files/makefun/rego/spec-rego-l073`; rebased onto
  `77d8ebecc7ecb8cc602a98ee1a7cb5b44137da29` on 2026-12-11 (L008-default landed 2026-12-11 20:31 CST;
  its files do not overlap any L073 file, rebase was clean, leaf files byte-identical before/after).
  Rebased branch commit: `3048421a04bf9b434c6cbbb3fc229a89ce112cbe`.
- Work tree at finish (only leaf-owned files): `M src/builtins/re2.js`, `?? docs/`,
  `?? src/builtins/re2/`, `?? test/L073-re2-examples.js`, `?? test/L073-re2.js`. No commit was
  made in the campaign clone; the entry repo holds the copy.

## Files (11)

- `src/builtins/re2.js` (39 lines) — registers `regex.match` / `regex.is_valid`, exports
  `compileRegex(pattern)`.
- `src/builtins/re2/scanner.js` (26), `parser.js` (176), `classes.js` (143) — Go-syntax
  scanner/parser, POSIX classes, error fragments.
- `src/builtins/re2/program.js` (56) — ordered Thompson instructions.
- `src/builtins/re2/vm.js` (81) — Pike VM, first thread per instruction/position, leftmost-first.
- `src/builtins/re2/unicode.js` (114), `categories.js` (213), `scripts.js` (207), `folds.js`
  (111) — Unicode 17.0 ranges and simple folds (derived from ICU 78.3, no runtime dependency).
- `test/L073-re2.js` (149), `test/L073-re2-examples.js` (27) — 23 tests.
- `docs/leaves/L073-re2.md` (33) — leaf note.

## Verification (orchestrator re-ran every number independently, twice, identical)

| Check | Run 1 | Run 2 |
| --- | ---: | ---: |
| Leaf tests (`node --test test/L073-re2.js test/L073-re2-examples.js`) | 23/23 | 23/23 |
| Public examples (`node tools/run.mjs --cases <dir with L073-re2.json>`) | 9/9 | 9/9 |
| Full suite (`node --test test/*.js`) | 34/34 | 34/34 |

- Example results byte-identical between runs; per case: ex1–ex2 `x = false`, ex3–ex7 `x = true`,
  ex8 `x = false`, ex9 empty result set — matching the fixture's expected bindings.

## Re-verification after rebase onto 77d8ebe (2026-12-11, user authorized)

| Check | Run 1 | Run 2 |
| --- | ---: | ---: |
| Leaf tests (`node --test test/L073-re2.js test/L073-re2-examples.js`) | 23/23 | 23/23 |
| Public examples (`node tools/run.mjs --cases <dir with L073-re2.json>`, scored on bindings vs fixture expect) | 9/9 | 9/9 |
| Full suite (`node --test test/*.js`) | 34/34 | 34/34 |

- Example run outputs byte-identical between the two rebase runs, same per-case results as before the rebase.
- No example failed because of L013-unify (which is not landed): the existing evaluator handles
  the bindings the examples use.
- Codex's offline differential check vs Go 1.27.1's regexp engine (via gojq in the local GitHub
  CLI): 8,523 pattern/text pairs agreed on match/capture offsets or parse messages.
- Note: bare `node --test test/` fails at directory resolution on Node 24.22.1 (both on the
  baseline and with the leaf); the full-suite counts above use explicit files `test/*.js`.

## Static checks (independent, since the pinned gate packages are unavailable)

- Every file ≤ 213 lines (limit 300). No JavaScript `RegExp` use anywhere in the leaf files.
- No banned globals (`process`, `Buffer`, `require`, etc.). One `constructor` hit in
  `scanner.js` is a class method definition, which `tools/gate/eslint.config.mjs` explicitly
  allows ("A class's own `constructor() {}` is a method definition, none of these").
- Max function complexity 11 (limit 20) per Codex's syntax-tree check; 137 source modules
  resolved from the public entry point, no import cycles, no layer violations (per Codex).

## Not verified locally

- Pinned ESLint / dependency-cruiser / jscpd gate: packages not installed, no-install constraint.
- OPA v1.23.0 binary comparison: no Docker/OPA available. Hidden cases are judged by the desk.
- The desk's `verify.mjs` verdict (Delta isolation, weight, parents, regressions) can only be
  known after submission.

## What remains before submission

- User review of this folder, then submit the 11 files to the desk round (already joined;
  submission `01a26504-1352-7053-81b3-0c24c2c34aca`, deadline 2026-12-18 20:00 CST).
- The desk's hidden cases are the final judge; a `not_reproduced`/`test_failed` outcome would
  mean the leaf's case set needs more work.

## Resubmission rebase (2026-12-12)

- First submission (2026-12-11, made_from `77d8ebe`) was judged 0 points "not reproduced":
  all 9 public cases need L013-unify, which landed at 21:33 CST, after judging at 21:19 CST.
  L013-unify, L014-collections and L011-functions have since landed.
- Rebased branch `l073-re2` onto campaign head
  `cee863033e92b2e48072373e6ecbbda04e517338` on 2026-12-12 (clean, no conflicts; leaf files
  byte-identical before/after). Rebased branch commit: `41dcd03c731166f3427c5e0a9d762ddd0e038eec`.
- Re-verification on the rebased code (run twice, identical): leaf tests 23/23, full suite
  50/50 (grew from 34/34 as L008/L011/L013/L014 tests landed; 0 failures), public examples
  9/9 via `tools/run.mjs` (result files byte-identical, bindings match `expect` for all 9).
- Resubmitted after the desk check allowance reopened (2026-12-12 20:57:38 CST), made_from
  `cee863033e92b2e48072373e6ecbbda04e517338`.
