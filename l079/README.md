# L079-glob — glob.match with delimiters (make.fun desk, campaign `spec-rego`)

Built by Codex (gpt-6.2-sol, reasoning effort high) in a fresh clone of the official campaign
repo https://github.com/makedotfun/spec-rego (head `cee863033e92b2e48072373e6ecbbda04e517338`,
branch `l079-glob`), with the user's explicit go-ahead to run code and tests in that repo.
Pure JavaScript, ES modules, no dependencies, no I/O. Design contract: `DESIGN.md` in the
campaign repo, OPA v1.23.0.

L079-glob is weight 5, wave 4, layer builtins. Its only parent is L014-collections, which has
landed (commit `9cb5a7f`), so it was buildable. It implements `glob.match` with delimiters
(gobwas/glob semantics, as OPA implements it) and `glob.quote_meta`, exporting
`compileGlob(pattern, delimiters)` for later leaves to reuse.

## What it does

- `glob.match(pattern, delimiters, value)`: boolean, whole-value anchored match on Unicode
  code points. `*` matches any run except where a delimiter begins, `**` (super glob) crosses
  delimiters, `?` matches exactly one non-delimiter code point, `[...]` classes (ranges,
  `!`/`^` negation, `]` literal as first char, backslash escapes), `{a,b,c}` alternation
  (nestable, may contain `*`, `?`, classes), `\` escapes the next character.
- Delimiters are an array of strings (usually `["."]`, `[":"]`, `["/"]`); they may be
  multi-character and are matched literally. Rego's `[]` defaults to `.` and `null` means
  unrestricted matching — this follows OPA and public case ex26, where the brief's prose
  disagreed. The JavaScript helper `compileGlob(pattern, [])` has no delimiters.
- Wrong operand types throw `eval_type_error` with exact messages (`operand N must be string
  but got X` / `must be array of strings but got X`); a malformed pattern (unbalanced `[`,
  `{`, trailing `\`, empty class) throws `eval_builtin_error` with a UTF-8 byte offset,
  never `false`.
- `glob.quote_meta(value)`: escapes `* ? [ ] { } \` so the result matches literally as a
  pattern. Wrong operand type throws `eval_type_error`.
- `compileGlob(pattern, delimiters)`: returns `{test(value)}`; the compiled program is a
  small token list (literals, wildcards, classes, branches) matched by an NFA simulation
  that visits each instruction at most once per position — iterative, no recursion, so
  deep groups (4,000 nested braces) and overlapping states do not blow the stack.

## Files here

- `src/builtins/glob.js` — the whole implementation (185 lines, max function complexity 16).
- `test/L079-glob.js` — 58 tests: wildcards with `.`/`:`/`/` delimiters, multi-char
  delimiters, code-point matching, classes, alternation, anchoring, `quote_meta`, exact
  operand/syntax error messages, deep-group stress, plus all 46 public examples from
  `examples/L079-glob.json`.
- `docs/leaves/L079-glob.md` — the leaf note.
- `L079-REPORT.md` — build + verification report.

## Verification (independently re-run by the parent agent, twice, numbers identical)

- Leaf tests: **58/58 pass** (both runs).
- Public examples (`tools/run.mjs` on `examples/L079-glob.json`): **46/46 pass** (both
  runs, result files byte-identical).
- Full repo suite (`node --test test/*.js`): **85/85 pass** (both runs; baseline before the
  change was 27/27, i.e. 3 test files — no regressions).
- Static self-check (official gate could not be installed locally: npm registry blocked):
  files ≤ 300 lines, max function complexity 16 (≤ 20), only relative imports, no node
  globals, no banned members, all 144 src modules reachable from `src/index.js` with no
  cycles, 0 duplicate 50-token windows in the new code.

## Not yet done

- Not submitted to make.fun (build-only task; desk check allowance exhausted until
  2026-12-12 20:57:38 CST — do not submit before then, and only on the user's confirmation).
- Official static gate (ESLint / dependency-cruiser / jscpd) and OPA v1.23.0 comparison not
  run locally; final verdict is the desk's hidden-case check.
