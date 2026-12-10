# G01-pipeline — Rego in JavaScript (make.fun desk, campaign `spec-rego`)

Built by Codex (gpt-6.2-sol, reasoning effort high) in the cloned official campaign
repo https://github.com/makedotfun/spec-rego (head `2837ab4`), with the user's
explicit go-ahead to run code and tests in that repo. Pure JavaScript, ES modules,
no dependencies, no I/O. Design contract: `DESIGN.md` in the campaign repo, OPA v1.23.0.

## What G01 covers (8 points, the only group doable first)

| Leaf | Weight | Files | Does |
|---|---|---|---|
| L001-api | 1 | `src/index.js`, `src/api/query.js` | Public API `rego({modules, data, input, query, strict})` + `RegoError` |
| L002-lexer | 1 | `src/lexer/lexer.js` | Every token of Rego v1, strings/raw strings, numbers, comments, `nl` flag |
| L003-parser | 2 | `src/parser/parser.js`, `src/parser/module.js` | Modules, rule heads, bodies, terms, precedence, refs, calls, `=`, `:=`, `with` |
| L004-modules | 1 | `src/compiler/modules.js`, `src/compiler/modules/tree.js` | Rule tree, call resolution, module compile errors |
| L005-eval | 2 | `src/eval/eval.js`, `src/eval/eval/refs.js` | Evaluation core: scalars, vars, refs, calls, builtin errors (strict/not) |
| L006-result | 1 | `src/result.js` | Result set: rows, canonical JSON text, sorting |

The other 90 leaves depend on G01. First valid build of G01 takes 8 points.

## Files here

- `src/` — the 10 implementation files (paths mirror the campaign repo).
- `test/` — 6 test files, one per leaf (49 tests total).
- `docs/leaves/` — 6 leaf notes.
- `G01-REPORT.md` — Codex's full report (changed files, per-leaf results, caveats).

## Verification results (run twice, identical)

- Leaf tests: **49 passed, 0 failed** in each run (L001 8, L002 7, L003 9, L004 7, L005 12, L006 6).
- Repo runner fixtures: **29 passed, 0 failed** in each run (22 results, 7 errors, 0 internal errors).
- OPA conformance examples: scanned all 2,172 cases in 78 files; **0 eligible** G01-only cases (0 passed, 0 failed) — the examples all need later leaves.
- Local static checks: 114 reachable source modules, max 254 lines, max complexity 19, 23 changed files.
- Campaign quality gate (ESLint etc.) could **not** run: its dependencies are not installed and nothing was installed. Docker and the OPA executable are also unavailable here, so pinned-image parity and hidden cases remain unverified.
- Known caveat (from G01-REPORT.md): legacy numeric spellings outside the design's JSON-number format, e.g. leading-dot decimals, are outside the exact number representation used here.

## Status

- NOT joined to the competition, NOT submitted. The round opens Dec 11 2026 20:00 CST,
  deadline Dec 18 2026 20:00 CST. The user reviews this work first.
- Still missing before joining/submitting: push this entry repo to GitHub
  (planned https://github.com/TingFengxiang/makefun-rego-desk-entry), then
  `makefun desk join` when the round opens, then submit the G01 leaves as a pull
  request against the campaign repo (or on the desk) while the round is open.
  The house's hidden cases and the full quality gate are the final check.
