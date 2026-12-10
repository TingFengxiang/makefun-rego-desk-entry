# G01-pipeline implementation report

Implemented L001–L006 as one local group. The source uses ES modules and the seed's exact value, registry, context, and compiler contracts.

## Changed files and coverage

| Leaf | Source | Tests | Leaf notes |
| --- | --- | --- | --- |
| L001-api | `src/index.js`, `src/api/query.js` | `test/L001-api.js` | `docs/leaves/L001-api.md` |
| L002-lexer | `src/lexer/lexer.js` | `test/L002-lexer.js` | `docs/leaves/L002-lexer.md` |
| L003-parser | `src/parser/parser.js`, `src/parser/module.js` | `test/L003-parser.js` | `docs/leaves/L003-parser.md` |
| L004-modules | `src/compiler/modules.js`, `src/compiler/modules/tree.js` | `test/L004-modules.js` | `docs/leaves/L004-modules.md` |
| L005-eval | `src/eval/eval.js`, `src/eval/eval/refs.js` | `test/L005-eval.js` | `docs/leaves/L005-eval.md` |
| L006-result | `src/result.js` | `test/L006-result.js` | `docs/leaves/L006-result.md` |

This report is an additional local deliverable. The campaign's submission paths cover the 22 leaf-owned files.

## Local verification

The leaf tests run independently with Node 24.22.1. The runner fixture corpus is separate from the converted examples. It uses hand-authored expectations for canonical text, exact numbers, input and base-data lookups, expression capture, and parse and compile errors.

| Leaf | Run 1 pass | Run 1 fail | Run 2 pass | Run 2 fail |
| --- | ---: | ---: | ---: | ---: |
| L001-api | 8 | 0 | 8 | 0 |
| L002-lexer | 7 | 0 | 7 | 0 |
| L003-parser | 9 | 0 | 9 | 0 |
| L004-modules | 7 | 0 | 7 | 0 |
| L005-eval | 12 | 0 | 12 | 0 |
| L006-result | 6 | 0 | 6 | 0 |
| **Total** | **49** | **0** | **49** | **0** |

- Ran `node tools/run.mjs --tree . --cases <local fixtures> --out <temporary output>` and compared every record against its expected canonical text. Each run passed 29 fixtures with 0 failures, 0 internal errors, and 0 budget or size failures.
- Scanned 2,172 OPA examples across 78 files on each run. The filter required every entry in `needs` to belong to G01. It selected 0 cases. The runner processed the filtered corpus twice, with **0 pass, 0 fail** each time.
- The local static check parsed the changed JavaScript and checked source imports, layers, reachability, cycles, file ownership, line limits, and complexity. The campaign's ESLint, dependency-cruiser, and jscpd gate could not load its missing dependencies under the local no-install constraint.
- The campaign verdict tools require the private job and expectation inputs. Local verification used the repo's stage-one runner.

## Compatibility evidence and remaining checks

- The pinned parser source guided keyword-headed refs, the contextual `contains` builtin name, whitespace at reference suffixes, default arguments, and source spans. The design specifies empty `if {}` bodies and separator-free query expressions. The lexer exposes UTF-16 source offsets and code-point columns. Legacy numeric spellings outside the design's JSON-number format, such as leading-dot decimals, are outside the exact number representation used here. [OPA v1.23.0 parser](https://github.com/open-policy-agent/opa/blob/v1.23.0/v1/ast/parser.go)
- The query capture preserves solitary false values, checks captures in iterating or multi-expression queries, and preserves row multiplicity. The evaluator collects builtin errors across branches and the strict switch returns the first collected error. Unit tests exercise strictness, relation laziness, and conflict propagation with test registrations. [OPA v1.23.0 query capture](https://github.com/open-policy-agent/opa/blob/v1.23.0/v1/rego/rego.go#L2603-L2642) [OPA v1.23.0 builtin evaluation](https://github.com/open-policy-agent/opa/blob/v1.23.0/v1/topdown/eval.go#L2290-L2356)
- Non-string object keys pass through Go-compatible inner JSON quoting before canonical outer encoding. The local tests include HTML-sensitive characters, numeric key spelling, and collisions between string and numeric keys. [OPA v1.23.0 value conversion](https://github.com/open-policy-agent/opa/blob/v1.23.0/v1/ast/term.go#L184-L254)
- Only the modules stage is registered. Rule execution, builtins, virtual-document extent and merge, and other grammar extensions are exercised at their registration boundaries using test implementations. Composition with the implementations of later leaves awaits those landings.
- Docker and the OPA executable are unavailable here. Runtime checks of the pinned OPA v1.23.0 image, the exact hidden-case records for all six leaves, composition regressions, and the campaign quality gate remain to be verified. Invalid JSON arguments and OPA compatibility forms outside the documented grammar were outside the local oracle comparison.
