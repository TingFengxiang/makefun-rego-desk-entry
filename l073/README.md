# L073-re2 — The RE2 engine (make.fun desk, campaign `spec-rego`)

Built by Codex (gpt-6.2-astra, reasoning effort high) in a fresh clone of the official campaign
repo https://github.com/makedotfun/spec-rego (head `074b8efa0769ca959c310eb941453a41afea9181`,
branch `l073-re2`), with the user's explicit go-ahead. Pure JavaScript, ES modules, no
dependencies, no I/O. Design contract: `DESIGN.md` in the campaign repo, OPA v1.23.0.

L073-re2 is weight 8, wave 4, layer builtins. Its only parent is L005-eval, which landed with
G01, so it was buildable. It is the biggest single open leaf: a full RE2 engine — Go's regexp
syntax with leftmost-first matching — behind `regex.match` and `regex.is_valid`, exporting
`compileRegex(pattern)` for the leaves below it (L074–L078).

## What it does

- Go regexp/syntax parser (not JavaScript's RegExp): literals, classes incl. POSIX classes,
  escapes, anchors, `.`, repetition with greedy/lazy forms, alternation, capturing /
  non-capturing / named groups, flags. Backreferences and lookahead/lookbehind are parse errors,
  as in Go.
- Thompson NFA + preference-ordered Pike VM: leftmost-first matching with code-point spans for
  every capture group. `exec(text, from)` returns null on no match, else `{match, groups}` with
  group 0 = whole match and `[-1, -1]` for unmatched groups.
- `regex.match(pattern, value)`: boolean, unanchored search; wrong operand types throw
  `eval_type_error`, a bad pattern throws `eval_builtin_error` with Go's parse message.
- `regex.is_valid(pattern)`: true/false — false (not an error) for a bad pattern or a non-string
  operand.

## Files here

- `src/builtins/re2.js` + `src/builtins/re2/` — the engine (parser, program, VM, Unicode
  tables; paths mirror the campaign repo).
- `test/` — `L073-re2.js` and `L073-re2-examples.js` (23 tests total).
- `docs/leaves/L073-re2.md` — the leaf note.
- `L073-REPORT.md` — the full report (files, verification numbers, caveats).

## Verification results (independently re-run by the orchestrator, twice, identical)

- Leaf tests: **23 passed, 0 failed** in each run.
- Public examples (`examples/L073-re2.json` via `tools/run.mjs`): **9/9** in each run, result
  files byte-identical (ex1–ex2 false, ex3–ex7 true, ex8 false, ex9 empty result set).
- Full repo suite (`node --test test/*.js`): **34 passed, 0 failed** in each run, no regressions.
- Codex also ran an offline differential check against Go's regexp engine: 8,523 pattern/text
  pairs agreed (match and capture offsets or parse messages).

## Not verified locally

- The pinned static gate (ESLint, dependency-cruiser, jscpd) could not run: its packages are not
  installed and installing is out of scope. Independent static checks done instead: every file
  ≤ 213 lines, no JavaScript `RegExp` shortcut, no banned globals, no `constructor`/`__proto__`/
  `prototype` member reaches (the one `constructor` hit is a class method definition, which the
  gate config explicitly allows), max function complexity 11 per Codex's syntax-tree check.
- OPA binary comparison not available locally; hidden cases are judged by the desk.
