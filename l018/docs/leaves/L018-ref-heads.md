# L018 General reference heads

A reference head contributes a value at a path under its ground prefix. For example, `p.q[x].r := v` evaluates `x` and `v` for every solution of the rule body. If the body binds `x` to `"a"` and `v` to `1`, the rule contributes `1` at `p.q.a.r`. A head without an explicit value contributes `true`. A `contains` head contributes a member to the set at its resolved path.

The evaluator carries bindings from each key into the remaining keys and head value. It combines contributions at their exact paths, accepts equal values, and unions `contains` members. Incompatible values at overlapping paths raise `eval_conflict_error`. Complete and set rules at ground descendant paths participate through their existing evaluators. A fully ground `contains` head such as `a.b contains x` uses the partial-set evaluator.

The leaf registers the `ref` rule kind. Whole documents are cached per evaluation context. A reference with a known first key at the rule node builds just that branch, so conflicts in sibling branches surface when those branches are read.

Run the leaf tests with `node --test --test-isolation=none test/L018-ref-heads.js` and the checked-in unit suite with `node --test --test-isolation=none test/*.js`.
