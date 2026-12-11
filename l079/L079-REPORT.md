# L079-glob build report

- Leaf: L079-glob, weight 5, wave 4, layer builtins (`glob.match` with delimiters,
  gobwas/glob semantics, + `glob.quote_meta`).
- Built by: Codex, model gpt-6.2-sol, reasoning effort high. One session stalled before
  its first turn (no session record after ~30 min — it was waiting on stdin; killed and
  retried with `< /dev/null`, after which it ran normally). The session that did the work
  finished with exit code 0.
- Working clone: `~/workspace/goals/taskbounty/hidden_files/makefun/rego/spec-rego-l079`,
  branch `l079-glob`, campaign head `cee863033e92b2e48072373e6ecbbda04e517338`
  (L011-functions just landed; L013-unify and L014-collections landed).
- Only parent L014-collections (commit `9cb5a7f`) — landed, so buildable. All 46 public
  examples' `needs` sets union to L001–L007, L009, L012, L013, L014 — all landed.
- Scope: only L079-owned files touched: `src/builtins/glob.js` (185 lines, stub replaced
  whole), `test/L079-glob.js` (164 lines, new), `docs/leaves/L079-glob.md` (21 lines, new).

## Design decisions

- Followed OPA and public case ex26 where they conflicted with the build brief: Rego's
  `[]` defaults to `.` and `null` means unrestricted matching. The JavaScript helper
  `compileGlob(pattern, [])` has no delimiters.
- Builtin functions take the operands array (`match([pattern, delimiters, value])`) —
  the registry calls `fn` with one array argument; the first version used separate
  arguments and every call failed with "operand 1 must be string but got array".
- Hand-written token-program + NFA simulation (no JavaScript RegExp for matching);
  code-point based; iterative, so 4,000-deep nested braces and overlapping alternation
  states do not recurse.

## Verification (Codex, then independently re-run by the parent agent)

| Check | Run 1 | Run 2 |
|---|---:|---:|
| Leaf tests (`node --test test/L079-glob*.js`) | 58/58 | 58/58 |
| Public examples (`tools/run.mjs`, `examples/L079-glob.json`) | 46/46 | 46/46 |
| Full suite (`node --test test/*.js`) | 85/85 | 85/85 |

- Public-example result files byte-identical across the two runs; every case ex1–ex46
  passed, bindings matched the fixture's expected results.
- Baseline before the change: 3 test files / 27 assertions, all pass — no regressions.
- Static self-check (official gate not installable locally — npm registry blocked):
  max function complexity 16 (≤ 20), files ≤ 300 lines, only relative imports, no banned
  globals/members, all 144 src modules reachable from `src/index.js`, no import cycles,
  0 duplicate 50-token windows in the new code. `node --check` clean, `git diff --check`
  clean.

## Entry repo

- Copied into `entry/l079/` (src/test/docs + README + this report), verified byte-identical
  with the clone via `cmp`.
- Not submitted to make.fun. Desk check allowance exhausted until 2026-12-12 20:57:38 CST;
  submit only on the user's explicit confirmation after that time. L018 must NOT be
  resubmitted (parser defects in G01-owned files, no leaf may fix them); L073 resubmit-prep
  cron is set for 2026-12-12 20:30 CST.
