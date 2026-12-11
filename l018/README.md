# L018-ref-heads — Rego in JavaScript (make.fun desk, campaign `spec-rego`)

Built by Codex (gpt-6.2-sol, reasoning effort high) in the cloned official campaign
repo https://github.com/makedotfun/spec-rego (head `074b8efa0769ca959c310eb941453a41afea9181`),
with the user's explicit go-ahead to run code and tests in that repo. Pure JavaScript, ES modules,
no dependencies, no I/O. Design contract: `DESIGN.md` in the campaign repo, OPA v1.23.0.

## What L018 covers (5 points, wave 2, lang layer)

General reference heads: variables anywhere in a head, e.g. `p.q[x].r := v`,
`a.b contains x`. A ref head contributes a value at a path under its ground prefix;
a head without an explicit value contributes `true`; a `contains` head contributes a
member to the set at its resolved path. Overlapping contributions at the same path
must agree (equal values accepted, `contains` members unioned); incompatible values
raise `eval_conflict_error`. Parents L007-complete, L009-partial-set and
L010-partial-object are all landed; a fully ground `contains` head reuses the
partial-set evaluator.

## Files here

- `src/lang/ref-heads.js` + `src/lang/ref-heads/` — the implementation (paths mirror the campaign repo).
- `test/L018-ref-heads.js` — 22 leaf tests.
- `docs/leaves/L018-ref-heads.md` — leaf note.
- `L018-REPORT.md` — verification numbers and caveats.

## Verification results (independently re-run by the main agent, not just Codex)

- Leaf tests: **22 passed, 0 failed**, run twice, identical both times.
- Checked-in unit suite (`node --test test/L012-assign.js test/L018-ref-heads.js`): **33 passed, 0 failed**.
- Public L018 examples (`examples/L018-ref-heads.json`, 32 cases, run with the repo's own `tools/run.mjs`): **21 passed, 11 failed**. All 11 failures are keyword cases (`default`/`else`/`every`/`false`/`if`/`import`/`in`/`not`/`null`/`some`/`true` keyword rule refheads) that need keyword parsing from other leaves (L017-else, L021-not, L022-some, …), outside L018's owned files. The same 11 fail identically on the unchanged baseline (stub), which passes only 7/32 — so L018 newly passes 14 cases with no regressions.
- Quality gate (checked by hand; ESLint/dependency-cruiser need uninstalled deps): all files ≤ 300 lines (largest 128), relative imports only, no Node globals (`process`, `globalThis`, `Buffer`, `eval`, `Function`, `Date`, `fetch`, `crypto`, `Intl`), no dynamic `import()`, no test special-casing. Hidden cases and the official quality gate were unavailable locally.
