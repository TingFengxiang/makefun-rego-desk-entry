# L018-ref-heads — build report

- Leaf: L018-ref-heads, weight 5, wave 2, lang layer. Campaign head: `074b8efa0769ca959c310eb941453a41afea9181` at build time; rebased onto `77d8ebecc7ecb8cc602a98ee1a7cb5b44137da29` on 2026-12-11 (L008-default landed 2026-12-11 20:31 CST; its files do not overlap any L018 file, rebase was clean, leaf files byte-identical before/after). Rebased branch commit: `769138b2f111f2113be5a195057d8e8471798fe3`.
- Builder: Codex, model gpt-6.2-sol, reasoning effort high, fresh session, `--sandbox workspace-write`, working directory the `l018-ref-heads` branch of a fresh clone of the official repo. User explicitly approved the build (and the earlier execution-risk stop was lifted by that approval).
- Files changed (L018-owned only): `src/lang/ref-heads.js` (stub replaced whole, 91 lines), `src/lang/ref-heads/compile.js` (83 lines), `src/lang/ref-heads/document.js` (94 lines), `test/L018-ref-heads.js` (128 lines, 22 tests), `docs/leaves/L018-ref-heads.md` (9 lines).

## Verification (all re-run independently by the main agent after Codex finished)

| Check | Result |
|---|---|
| Leaf tests `node --test test/L018-ref-heads.js`, run 1 | 22 passed, 0 failed |
| Leaf tests, run 2 | 22 passed, 0 failed (identical) |
| Checked-in unit suite `node --test test/L012-assign.js test/L018-ref-heads.js` | 33 passed, 0 failed |
| Public L018 examples, 32 cases (`tools/run.mjs`, scored with `tools/canon.mjs` semantics: bindings compared, error codes + `contains` message checked) | 21 passed, 11 failed |
| Same 32 examples on the unchanged baseline (stub, clean worktree at 074b8ef) | 7 passed, 25 failed — the same 11 keyword cases fail there too, so L018 adds 14 newly passing cases and regresses none |

## Re-verification after rebase onto 77d8ebe (2026-12-11, user authorized)

| Check | Result |
|---|---|
| Leaf tests `node --test test/L018-ref-heads.js`, run 1 | 22 passed, 0 failed |
| Leaf tests, run 2 | 22 passed, 0 failed (identical) |
| Checked-in unit suite `node --test test/L012-assign.js test/L018-ref-heads.js` | 33 passed, 0 failed |
| Public L018 examples, 32 cases (`tools/run.mjs`, two runs) | Run outputs byte-identical; all 32 case records byte-identical to the pre-rebase run (verified against a worktree of the pre-rebase commit 80a3f8d) — same 21 passed / 11 failed, 0 regressions |

The 11 failing examples are all keyword cases (ex3–ex11, ex13, ex14: `default`, `else`, `every`, `false`, `if`, `import`, `in`, `not`, `null`, `some`, `true` keyword rule refheads). They fail with parse errors that come from keyword parsing in other leaves' files, which L018 may not touch.

## Caveats

- Hidden desk cases and the official quality gate (ESLint, dependency-cruiser, duplication) could not be run locally: their dependencies are not installed and were not installed on purpose. Hand-checked: file lengths, relative-only imports, no banned globals, no test special-casing.
- No OPA binary/Docker locally, so no direct OPA v1.23.0 comparison; the public examples are OPA's own conformance cases converted by the campaign.
- Full public example suite across all leaves was not re-run by the main agent (Codex reported 577 passed / 1,595 failed overall, with 16 newly passing and none regressed); most leaves are still stubs, so most of those failures are pre-existing.
- Not submitted to make.fun yet — user reviews first. Desk join (01a26504-1352-7053-81b3-0c24c2c34aca) is still valid until Dec 18 20:00 CST.
